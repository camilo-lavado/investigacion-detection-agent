/**
 * CONFIGURACIÓN
 * =============
 * Todo se controla por variables de entorno (estilo "12-factor"). Valores por defecto SEGUROS:
 *  - no confiar en cabeceras de proxy,
 *  - no bloquear nada (solo observar),
 *  - sin rangos de IP cargados => no se puede "verificar" a nadie (ver ADR-003).
 */
import { randomBytes } from 'node:crypto';
import type { Severity } from './types.ts';

export interface Config {
  port: number;
  /** Modo laboratorio: panel interactivo + simulador + permite fijar la IP con X-Lab-Client-IP. NUNCA en producción. */
  labMode: boolean;
  /** Cuántos proxies de confianza hay delante (0 = ninguno). Ver net/clientIp.ts. */
  trustedProxyHops: number;
  ipRangesFile: string | undefined;
  alertWebhookUrl: string | undefined;
  alertMinSeverity: Severity;
  alertCooldownMs: number;
  /** Respuesta 403 a suplantaciones confirmadas. Apagado por defecto: primero observar (ADR-005). */
  blockSpoofed: boolean;
  canarySecret: string;
  /** Valor del header `Content-Usage` (borrador IETF aipref). Es una preferencia, no una barrera. */
  contentUsage: string;
  logIpMode: 'full' | 'masked';
  eventsFile: string | undefined;
  alertsFile: string | undefined;
}

const SEVERITIES: Severity[] = ['none', 'info', 'warn', 'high'];

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const labMode = env.LAB_MODE === '1';
  const minSev = (env.ALERT_MIN_SEVERITY ?? 'warn') as Severity;
  if (!SEVERITIES.includes(minSev)) throw new Error(`ALERT_MIN_SEVERITY inválido: ${minSev}`);

  return {
    port: Number(env.PORT ?? 3000),
    labMode,
    trustedProxyHops: Number(env.TRUST_PROXY_HOPS ?? 0),
    ipRangesFile: env.IP_RANGES_FILE,
    alertWebhookUrl: env.ALERT_WEBHOOK_URL,
    alertMinSeverity: labMode ? 'info' : minSev,
    // En el laboratorio el "enfriamiento" es corto para poder ver la deduplicación haciendo dos clics seguidos.
    alertCooldownMs: Number(env.ALERT_COOLDOWN_MS ?? (labMode ? 4_000 : 600_000)),
    blockSpoofed: env.BLOCK_SPOOFED === '1',
    // Si no se define, se genera uno al arrancar: los canarios emitidos antes de reiniciar dejan de validar (aceptable).
    canarySecret: env.CANARY_SECRET ?? randomBytes(32).toString('hex'),
    contentUsage: env.CONTENT_USAGE ?? 'train-ai=n',
    logIpMode: labMode ? 'full' : env.LOG_IP_MODE === 'full' ? 'full' : 'masked',
    eventsFile: env.EVENTS_FILE,
    alertsFile: env.ALERTS_FILE,
  };
}

export const SEVERITY_ORDER: Record<Severity, number> = { none: 0, info: 1, warn: 2, high: 3 };
