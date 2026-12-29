import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { readPositiveIntEnv } from '../common/cache/memory-ttl-cache';
import { isPublicIp } from '../common/http/client-ip';
import {
  FixedWindowCounter,
  RateLimitRule,
} from '../common/rate-limit/fixed-window-counter';
import { TooManyAttemptsException } from '../common/rate-limit/too-many-attempts.exception';

const LOGIN_WINDOW_MS = 15 * 60_000;
const EMAIL_WINDOW_MS = 60 * 60_000;

export type AuthEmailKind = 'password-reset' | 'email-verification';

/**
 * Limita tentativas nos endpoints públicos de autenticação.
 *
 * Os limites por IP são folgados porque turmas inteiras acessam pela mesma rede
 * da universidade. Quando o IP recebido é interno, a regra por IP não se aplica:
 * ele seria igual para todos e bloquearia a plataforma inteira.
 */
@Injectable()
export class AuthRateLimitService {
  private readonly counter = new FixedWindowCounter();

  private readonly loginPerEmailAndIp = readPositiveIntEnv(
    'AUTH_LOGIN_MAX_FAILURES',
    10,
  );
  private readonly loginPerEmail = readPositiveIntEnv(
    'AUTH_LOGIN_MAX_FAILURES_PER_ACCOUNT',
    50,
  );
  private readonly loginPerIp = readPositiveIntEnv(
    'AUTH_LOGIN_MAX_FAILURES_PER_IP',
    300,
  );
  private readonly emailsPerAddress = readPositiveIntEnv(
    'AUTH_EMAIL_MAX_REQUESTS',
    5,
  );
  private readonly emailsPerIp = readPositiveIntEnv(
    'AUTH_EMAIL_MAX_REQUESTS_PER_IP',
    200,
  );

  constructor(
    @InjectPinoLogger(AuthRateLimitService.name)
    private readonly logger: PinoLogger,
  ) {}

  /**
   * Executa o login contando só credenciais recusadas. A tentativa é reservada
   * antes e devolvida depois; conferir apenas no fim deixaria passar uma rajada
   * de requisições simultâneas.
   */
  async guardLogin<T>(
    email: string,
    ip: string | undefined,
    attempt: () => Promise<T>,
  ): Promise<T> {
    const account = this.normalizeEmail(email);
    const pairKey = `login:pair:${account}|${ip ?? ''}`;
    const rules: RateLimitRule[] = [
      {
        key: pairKey,
        limit: this.loginPerEmailAndIp,
        windowMs: LOGIN_WINDOW_MS,
      },
      {
        key: `login:email:${account}`,
        limit: this.loginPerEmail,
        windowMs: LOGIN_WINDOW_MS,
      },
      ...this.ipRule('login', ip, this.loginPerIp, LOGIN_WINDOW_MS),
    ];
    this.consumeOrThrow('login', rules, ip);

    try {
      const result = await attempt();
      this.counter.refund(rules);
      this.counter.reset(pairKey);
      return result;
    } catch (err) {
      if (!(err instanceof UnauthorizedException)) {
        this.counter.refund(rules);
      }
      throw err;
    }
  }

  /**
   * Limita pedidos que disparam email. Conta antes de consultar a conta, então o
   * bloqueio não revela se o endereço está cadastrado.
   */
  assertCanRequestEmail(
    kind: AuthEmailKind,
    email: string,
    ip: string | undefined,
  ): void {
    this.consumeOrThrow(
      kind,
      [
        {
          key: `${kind}:email:${this.normalizeEmail(email)}`,
          limit: this.emailsPerAddress,
          windowMs: EMAIL_WINDOW_MS,
        },
        ...this.ipRule(kind, ip, this.emailsPerIp, EMAIL_WINDOW_MS),
      ],
      ip,
    );
  }

  private consumeOrThrow(
    action: string,
    rules: RateLimitRule[],
    ip: string | undefined,
  ): void {
    const waitMs = this.counter.consume(rules);
    if (waitMs === 0) {
      return;
    }
    this.logger.warn(
      { event: 'AUTH_RATE_LIMITED', action, ip: ip ?? 'n/a' },
      'Limite de tentativas atingido',
    );
    throw new TooManyAttemptsException(waitMs);
  }

  private ipRule(
    action: string,
    ip: string | undefined,
    limit: number,
    windowMs: number,
  ): RateLimitRule[] {
    return isPublicIp(ip)
      ? [{ key: `${action}:ip:${ip}`, limit, windowMs }]
      : [];
  }

  /** Mesma normalização usada na busca do usuário. */
  private normalizeEmail(email: string): string {
    return email.toLowerCase().trim();
  }
}
