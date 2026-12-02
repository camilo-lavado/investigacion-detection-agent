/**
 * CIDR / IP
 * =========
 * QUÉ: comprobar si una IP cae dentro de un rango "1.2.3.0/24" (IPv4 o IPv6), sin librerías.
 * POR QUÉ: los operadores publican sus rangos como CIDR; verificar un bot = "¿esta IP está en la lista?".
 * IDEA: convertir la IP a un número grande (BigInt) y comparar solo los bits de la red (prefijo).
 *
 * TRAMPA CLÁSICA (probada en test/cidr.test.ts): un servidor con socket "dual-stack" entrega las IPv4
 * como "::ffff:203.0.113.5". Si no se normaliza, JAMÁS coincidiría con un rango IPv4 y todo bot real
 * parecería suplantado. Por eso `parseIp` des-mapea esa forma.
 */
import { isIP } from 'node:net';

export interface ParsedIp {
  version: 4 | 6;
  value: bigint;
}

export interface Cidr {
  version: 4 | 6;
  network: bigint;
  prefix: number;
  text: string;
}

function v4ToBigInt(ip: string): bigint {
  return ip.split('.').reduce((acc, part) => (acc << 8n) | BigInt(Number(part)), 0n);
}

function v4ToTwoHextets(ip: string): string[] {
  const [a = 0, b = 0, c = 0, d = 0] = ip.split('.').map(Number);
  return [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
}

function v6ToBigInt(input: string): bigint {
  const zone = input.indexOf('%'); // fe80::1%eth0 -> quitar la "zona"
  const ip = zone >= 0 ? input.slice(0, zone) : input;
  const split = (s: string) => (s === '' ? [] : s.split(':'));
  const expand = (groups: string[]) => groups.flatMap((g) => (g.includes('.') ? v4ToTwoHextets(g) : [g]));

  let groups: string[];
  const dbl = ip.indexOf('::');
  if (dbl >= 0) {
    const head = expand(split(ip.slice(0, dbl)));
    const tail = expand(split(ip.slice(dbl + 2)));
    groups = [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail];
  } else {
    groups = expand(split(ip));
  }
  return groups.reduce((acc, g) => (acc << 16n) | BigInt(`0x${g}`), 0n);
}

export function parseIp(input: string): ParsedIp | null {
  let ip = input.trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) ip = mapped[1]; // des-mapear IPv4-en-IPv6
  const version = isIP(ip.split('%')[0] ?? ip);
  if (version === 4) return { version: 4, value: v4ToBigInt(ip) };
  if (version === 6) return { version: 6, value: v6ToBigInt(ip) };
  return null;
}

export function parseCidr(text: string): Cidr | null {
  const [addr, prefixText] = text.trim().split('/');
  if (!addr) return null;
  const ip = parseIp(addr);
  if (!ip) return null;
  const bits = ip.version === 4 ? 32 : 128;
  const prefix = prefixText === undefined ? bits : Number(prefixText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) return null;
  return { version: ip.version, network: ip.value, prefix, text: text.trim() };
}

export function cidrContains(cidr: Cidr, ipText: string): boolean {
  const ip = parseIp(ipText);
  if (!ip || ip.version !== cidr.version) return false;
  const bits = cidr.version === 4 ? 32n : 128n;
  const shift = bits - BigInt(cidr.prefix); // bits "de host" que se ignoran
  return ip.value >> shift === cidr.network >> shift;
}

export function sameIp(a: string, b: string): boolean {
  const pa = parseIp(a);
  const pb = parseIp(b);
  return !!pa && !!pb && pa.version === pb.version && pa.value === pb.value;
}

/** Para guardar en logs sin identificar a una persona: 203.0.113.77 -> 203.0.113.0 ; IPv6 -> primeros 3 grupos. */
export function maskIp(ipText: string): string {
  const ip = parseIp(ipText);
  if (!ip) return 'invalid';
  if (ip.version === 4) return ip.value.toString(16).padStart(8, '0').replace(/(..)(..)(..)../, (_, a, b, c) =>
    `${parseInt(a, 16)}.${parseInt(b, 16)}.${parseInt(c, 16)}.0`);
  const groups = ip.value.toString(16).padStart(32, '0').match(/.{4}/g) ?? [];
  return `${groups.slice(0, 3).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::`;
}
