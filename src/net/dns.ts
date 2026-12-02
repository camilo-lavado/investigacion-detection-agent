/**
 * VERIFICACIÓN POR DNS INVERSO CONFIRMADO (FCrDNS)
 * ================================================
 * QUÉ: el método clásico para comprobar a Googlebot (y a otros que no publican rangos de IP).
 * CÓMO: 1) DNS inverso de la IP -> nombre (crawl-66-249-66-1.googlebot.com)
 *       2) el nombre debe terminar en un dominio del operador
 *       3) DNS directo de ese nombre -> debe devolver la MISMA IP.
 * POR QUÉ el paso 3 NO es opcional: el dueño de una IP controla su registro PTR y puede escribir
 *   "crawl-1.googlebot.com" ahí. Pero NO puede hacer que googlebot.com apunte a su IP.
 *
 * El resolvedor es INYECTABLE para poder probar sin red (ver test/dns.test.ts).
 */
import { promises as dns } from 'node:dns';
import { sameIp } from './cidr.ts';

export interface DnsResolver {
  reverse(ip: string): Promise<string[]>;
  forward(hostname: string): Promise<string[]>;
}

const withTimeout = <T>(p: Promise<T>, fallback: T, ms = 1500): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

export const systemDns: DnsResolver = {
  reverse: (ip) => withTimeout(dns.reverse(ip), []),
  forward: async (host) => {
    const [a, aaaa] = await Promise.all([withTimeout(dns.resolve4(host), []), withTimeout(dns.resolve6(host), [])]);
    return [...a, ...aaaa];
  },
};

export interface FcrDnsResult {
  ok: boolean;
  hostname?: string;
  reason: string;
}

export async function verifyFcrDns(ip: string, suffixes: string[], resolver: DnsResolver): Promise<FcrDnsResult> {
  const names = await resolver.reverse(ip);
  if (names.length === 0) return { ok: false, reason: 'La IP no tiene registro DNS inverso (PTR).' };

  for (const name of names) {
    const host = name.toLowerCase().replace(/\.$/, '');
    if (!suffixes.some((s) => host.endsWith(s))) continue;
    const forward = await resolver.forward(host);
    if (forward.some((addr) => sameIp(addr, ip))) {
      return { ok: true, hostname: host, reason: `PTR ${host} y su resolución directa devuelve la misma IP.` };
    }
    return { ok: false, hostname: host, reason: `El PTR dice ${host} pero ese nombre NO resuelve a ${ip} (PTR falsificado).` };
  }
  return { ok: false, reason: `Ningún PTR (${names.join(', ')}) pertenece a los dominios esperados (${suffixes.join(', ')}).` };
}
