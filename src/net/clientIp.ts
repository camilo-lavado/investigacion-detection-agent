/**
 * ¿DE QUÉ IP VIENE REALMENTE LA PETICIÓN?
 * =======================================
 * Toda la verificación por red (ADR-003) descansa en esta función: si la IP es falsa, todo lo demás también.
 *
 * REGLA DE ORO: la IP confiable es la de la conexión TCP (`socket.remoteAddress`). Cabeceras como
 * `X-Forwarded-For` las escribe el cliente, así que cualquiera puede inventarlas… salvo la parte que
 * AÑADE un proxy tuyo. Por eso:
 *   - Sin proxy delante  (hops = 0): usar SOLO el socket. Ignorar X-Forwarded-For.
 *   - Con N proxies tuyos (hops = N): la IP del cliente es la N-ésima contando DESDE LA DERECHA.
 *     (El elemento de más a la izquierda es el que el atacante controla.)
 *
 * MODO LABORATORIO: para poder simular "una petición desde la IP de OpenAI" en tu computador, el
 * laboratorio acepta `X-Lab-Client-IP`, pero SOLO si labMode está activo Y la conexión viene de loopback.
 * En producción esa cabecera se ignora por completo.
 */
import type { Headers } from '../types.ts';
import { parseIp } from './cidr.ts';

export interface ClientIpOptions {
  trustedProxyHops: number;
  labMode: boolean;
}

function isLoopback(ip: string): boolean {
  const p = parseIp(ip);
  if (!p) return false;
  if (p.version === 4) return p.value >> 24n === 127n;
  return p.value === 1n; // ::1
}

/** Normaliza "::ffff:1.2.3.4" -> "1.2.3.4" para que todo el resto del sistema compare igual. */
export function normalizeIp(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip.trim());
  return mapped?.[1] ?? ip.trim();
}

export function resolveClientIp(socketIp: string, headers: Headers, opts: ClientIpOptions): string {
  const socket = normalizeIp(socketIp);

  if (opts.labMode && isLoopback(socket)) {
    const forced = headers['x-lab-client-ip'];
    if (forced && parseIp(forced)) return normalizeIp(forced);
  }

  if (opts.trustedProxyHops > 0) {
    const chain = (headers['x-forwarded-for'] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // chain = [lo que dijo el cliente..., IP que vio proxy1, IP que vio proxy2…]
    const idx = chain.length - opts.trustedProxyHops;
    const candidate = chain[idx];
    if (candidate && parseIp(candidate)) return normalizeIp(candidate);
  }
  return socket;
}
