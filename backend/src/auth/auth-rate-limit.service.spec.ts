import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { TooManyAttemptsException } from '../common/rate-limit/too-many-attempts.exception';

const IP = '200.130.1.1';

describe('AuthRateLimitService', () => {
  let service: AuthRateLimitService;
  let warn: jest.Mock;

  const ok = () => Promise.resolve('ok');
  const wrong = () => Promise.reject(new UnauthorizedException());

  async function fail(times: number, email = 'a@x.com', ip: string = IP) {
    for (let i = 0; i < times; i++) {
      await expect(service.guardLogin(email, ip, wrong)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  }

  beforeEach(() => {
    warn = jest.fn();
    service = new AuthRateLimitService({ warn } as unknown as PinoLogger);
  });

  it('bloqueia a conta após 10 senhas erradas do mesmo IP, sem executar o login', async () => {
    await fail(10);
    const attempt = jest.fn(ok);
    await expect(service.guardLogin(' A@X.com', IP, attempt)).rejects.toThrow(
      TooManyAttemptsException,
    );
    expect(attempt).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      { event: 'AUTH_RATE_LIMITED', action: 'login', ip: IP },
      expect.any(String),
    );
  });

  it('o bloqueio não atinge o dono da conta em outro IP', async () => {
    await fail(10);
    await expect(service.guardLogin('a@x.com', '200.1.1.9', ok)).resolves.toBe(
      'ok',
    );
  });

  it('soma as falhas de vários IPs contra a mesma conta', async () => {
    for (let i = 0; i < 5; i++) {
      await fail(10, 'a@x.com', `200.1.1.${i}`);
    }
    await expect(
      service.guardLogin('a@x.com', '200.1.1.99', ok),
    ).rejects.toThrow(TooManyAttemptsException);
  });

  it('acerto zera as falhas anteriores da conta naquele IP', async () => {
    await fail(9);
    await service.guardLogin('a@x.com', IP, ok);
    await fail(9);
    await expect(service.guardLogin('a@x.com', IP, ok)).resolves.toBe('ok');
  });

  it('logins corretos de uma turma inteira no mesmo IP não contam', async () => {
    for (let i = 0; i < 800; i++) {
      await service.guardLogin(`aluno${i}@x.com`, IP, ok);
    }
    await expect(service.guardLogin('b@x.com', IP, ok)).resolves.toBe('ok');
  });

  it('bloqueia o IP que erra em muitas contas diferentes', async () => {
    for (let i = 0; i < 300; i++) {
      await fail(1, `u${i}@x.com`);
    }
    await expect(service.guardLogin('novo@x.com', IP, ok)).rejects.toThrow(
      TooManyAttemptsException,
    );
  });

  it('IP interno nunca bloqueia as outras contas', async () => {
    for (let i = 0; i < 400; i++) {
      await fail(1, `u${i}@x.com`, '10.42.0.1');
    }
    await expect(
      service.guardLogin('novo@x.com', '10.42.0.1', ok),
    ).resolves.toBe('ok');
  });

  it('rajada simultânea não passa do limite', async () => {
    const attempt = jest.fn(wrong);
    await Promise.allSettled(
      Array.from({ length: 40 }, () =>
        service.guardLogin('a@x.com', IP, attempt),
      ),
    );
    expect(attempt).toHaveBeenCalledTimes(10);
  });

  it('erros que não são de credencial não contam', async () => {
    for (let i = 0; i < 20; i++) {
      await expect(
        service.guardLogin('a@x.com', IP, () =>
          Promise.reject(new ForbiddenException()),
        ),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('limita pedidos de email por endereço, separando os tipos', () => {
    for (let i = 0; i < 5; i++) {
      service.assertCanRequestEmail('password-reset', 'a@x.com', undefined);
    }
    expect(() =>
      service.assertCanRequestEmail('password-reset', 'A@x.com', undefined),
    ).toThrow(TooManyAttemptsException);
    expect(() =>
      service.assertCanRequestEmail('email-verification', 'a@x.com', undefined),
    ).not.toThrow();
  });

  it('informa o tempo de espera', () => {
    const plural = new TooManyAttemptsException(14.2 * 60_000);
    expect(plural.getStatus()).toBe(429);
    expect(plural.getResponse()).toEqual({
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.',
      retryAfterSeconds: 852,
    });
    expect(new TooManyAttemptsException(1000).message).toContain('1 minuto ');
  });
});
