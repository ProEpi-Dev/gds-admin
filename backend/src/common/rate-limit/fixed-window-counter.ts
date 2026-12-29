type Bucket = { count: number; resetAt: number };

export type RateLimitRule = {
  key: string;
  /** Máximo de ocorrências na janela; 0 desliga a regra. */
  limit: number;
  windowMs: number;
};

const DEFAULT_MAX_KEYS = 50_000;

/**
 * Contador em memória por janela fixa. Vale por processo: reiniciar zera, e
 * várias réplicas teriam contagens independentes.
 */
export class FixedWindowCounter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly maxKeys = DEFAULT_MAX_KEYS) {}

  /**
   * Conta uma ocorrência em todas as regras, ou em nenhuma se alguma já estiver
   * esgotada. Devolve os milissegundos até liberar (0 = permitido).
   */
  consume(rules: RateLimitRule[]): number {
    const now = Date.now();
    const active = rules.filter((rule) => rule.limit > 0);
    const waitMs = Math.max(
      0,
      ...active.map((rule) => this.remainingBlockMs(rule, now)),
    );
    if (waitMs > 0) {
      return waitMs;
    }
    active.forEach((rule) => this.increment(rule, now));
    return 0;
  }

  /** Desfaz uma ocorrência que não deveria contar. */
  refund(rules: RateLimitRule[]): void {
    for (const { key } of rules) {
      const bucket = this.buckets.get(key);
      if (!bucket) {
        continue;
      }
      bucket.count -= 1;
      if (bucket.count <= 0) {
        this.buckets.delete(key);
      }
    }
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  get size(): number {
    return this.buckets.size;
  }

  private remainingBlockMs(rule: RateLimitRule, now: number): number {
    const bucket = this.buckets.get(rule.key);
    if (!bucket || bucket.resetAt <= now || bucket.count < rule.limit) {
      return 0;
    }
    return bucket.resetAt - now;
  }

  private increment(rule: RateLimitRule, now: number): void {
    const bucket = this.buckets.get(rule.key);
    if (bucket && bucket.resetAt > now) {
      bucket.count += 1;
      return;
    }
    this.buckets.delete(rule.key);
    this.makeRoom(now);
    this.buckets.set(rule.key, { count: 1, resetAt: now + rule.windowMs });
  }

  /** Impede que chaves inventadas por um atacante esgotem a memória. */
  private makeRoom(now: number): void {
    if (this.buckets.size < this.maxKeys) {
      return;
    }
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next().value as string;
      this.buckets.delete(oldest);
    }
  }
}
