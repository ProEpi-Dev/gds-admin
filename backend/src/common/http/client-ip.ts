import type { Request } from 'express';
import { BlockList, isIP } from 'node:net';

/**
 * Valor de `trust proxy` do Express. O backend só é alcançado pelo ingress do
 * cluster, que tem IP privado e descarta o X-Forwarded-For enviado pelo cliente.
 * Confiar apenas em endereços internos impede que alguém de fora forje o IP.
 */
export const TRUSTED_PROXIES = ['loopback', 'uniquelocal'];

const IPV4_MAPPED_PREFIX = '::ffff:';

const internalNetworks = new BlockList();
internalNetworks.addSubnet('10.0.0.0', 8, 'ipv4');
internalNetworks.addSubnet('172.16.0.0', 12, 'ipv4');
internalNetworks.addSubnet('192.168.0.0', 16, 'ipv4');
internalNetworks.addSubnet('127.0.0.0', 8, 'ipv4');
internalNetworks.addAddress('::1', 'ipv6');
internalNetworks.addSubnet('fc00::', 7, 'ipv6');

type RequestWithIp = Pick<Request, 'ip'> & {
  socket?: { remoteAddress?: string };
};

/** IP do cliente, já descontados os proxies confiáveis. */
export function resolveClientIp(req: RequestWithIp): string | undefined {
  const ip = req.ip || req.socket?.remoteAddress;
  if (!ip) {
    return undefined;
  }
  return ip.startsWith(IPV4_MAPPED_PREFIX)
    ? ip.slice(IPV4_MAPPED_PREFIX.length)
    : ip;
}

/**
 * Indica se o IP identifica alguém de fora. Um IP interno significa que a rede
 * do cluster escondeu a origem, e nesse caso ele é o mesmo para todos.
 */
export function isPublicIp(ip: string | undefined): ip is string {
  const version = ip ? isIP(ip) : 0;
  if (!ip || version === 0) {
    return false;
  }
  return !internalNetworks.check(ip, version === 6 ? 'ipv6' : 'ipv4');
}
