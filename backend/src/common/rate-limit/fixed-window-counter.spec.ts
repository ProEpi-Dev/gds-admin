import { FixedWindowCounter } from './fixed-window-counter';

describe('FixedWindowCounter', () => {
  const rule = { key: 'a', limit: 2, windowMs: 1000 };

  beforeEach(() => jest.useFakeTimers().setSystemTime(0));
  afterEach(() => jest.useRealTimers());

  it('bloqueia ao atingir o limite e libera no fim da janela', () => {
    const counter = new FixedWindowCounter();
    expect(counter.consume([rule])).toBe(0);
    jest.setSystemTime(400);
    expect(counter.consume([rule])).toBe(0);
    expect(counter.consume([rule])).toBe(600);
    jest.setSystemTime(1000);
    expect(counter.consume([rule])).toBe(0);
  });

  it('não conta em nenhuma regra quando uma delas está esgotada', () => {
    const counter = new FixedWindowCounter();
    const full = { key: 'full', limit: 1, windowMs: 1000 };
    counter.consume([full]);
    expect(counter.consume([full, rule])).toBe(1000);
    expect(counter.size).toBe(1);
  });

  it('limite 0 desliga a regra', () => {
    const counter = new FixedWindowCounter();
    const off = { ...rule, limit: 0 };
    counter.consume([off]);
    expect(counter.consume([off])).toBe(0);
    expect(counter.size).toBe(0);
  });

  it('refund devolve a ocorrência e reset zera a chave', () => {
    const counter = new FixedWindowCounter();
    counter.consume([rule]);
    counter.consume([rule]);
    counter.refund([rule, { ...rule, key: 'inexistente' }]);
    expect(counter.consume([rule])).toBe(0);
    counter.reset('a');
    expect(counter.size).toBe(0);
    counter.consume([rule]);
    counter.refund([rule]);
    expect(counter.size).toBe(0);
  });

  it('respeita o teto de chaves, descartando antes as vencidas', () => {
    const counter = new FixedWindowCounter(2);
    counter.consume([{ ...rule, key: 'vencida', windowMs: 10 }]);
    counter.consume([{ ...rule, key: 'b' }]);
    jest.setSystemTime(20);
    counter.consume([{ ...rule, key: 'c' }]);
    expect(counter.size).toBe(2);
    counter.consume([{ ...rule, key: 'd' }]);
    expect(counter.size).toBe(2);
  });
});
