import * as express from 'express';
import * as request from 'supertest';
import { isPublicIp, resolveClientIp, TRUSTED_PROXIES } from './client-ip';

describe('client-ip', () => {
  describe('resolveClientIp', () => {
    it('usa req.ip e, na falta dele, o endereço do socket', () => {
      expect(resolveClientIp({ ip: '200.1.2.3' })).toBe('200.1.2.3');
      expect(
        resolveClientIp({
          ip: undefined,
          socket: { remoteAddress: '1.1.1.1' },
        }),
      ).toBe('1.1.1.1');
      expect(resolveClientIp({ ip: undefined })).toBeUndefined();
    });

    it('remove o prefixo de IPv4 mapeado em IPv6', () => {
      expect(resolveClientIp({ ip: '::ffff:200.1.2.3' })).toBe('200.1.2.3');
    });
  });

  describe('isPublicIp', () => {
    it.each(['200.130.1.1', '172.32.0.1', '2804:14c::1'])(
      'reconhece %s como externo',
      (ip) => expect(isPublicIp(ip)).toBe(true),
    );

    it.each([
      '10.42.0.1',
      '172.16.0.1',
      '192.168.0.9',
      '127.0.0.1',
      '::1',
      'fd00::1',
      'lixo',
      '',
      undefined,
    ])('não trata %s como externo', (ip) => expect(isPublicIp(ip)).toBe(false));
  });

  describe('com trust proxy no Express', () => {
    function buildApp(trust: string[] | false) {
      const app = express();
      app.set('trust proxy', trust);
      app.get('/', (req, res) => {
        res.json({ ip: resolveClientIp(req) });
      });
      return app;
    }

    it('devolve o IP informado pelo ingress', async () => {
      const res = await request(buildApp(TRUSTED_PROXIES))
        .get('/')
        .set('X-Forwarded-For', '200.130.1.1');
      expect(res.body.ip).toBe('200.130.1.1');
    });

    it('ignora o endereço forjado antes do IP externo', async () => {
      const res = await request(buildApp(TRUSTED_PROXIES))
        .get('/')
        .set('X-Forwarded-For', '8.8.8.8, 200.130.1.1, 10.42.0.1');
      expect(res.body.ip).toBe('200.130.1.1');
    });

    it('sem proxy confiável, ignora o cabeçalho', async () => {
      const res = await request(buildApp(false))
        .get('/')
        .set('X-Forwarded-For', '200.130.1.1');
      expect(res.body.ip).toBe('127.0.0.1');
    });
  });
});
