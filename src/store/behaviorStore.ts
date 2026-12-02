/**
 * MEMORIA DE COMPORTAMIENTO (ventana deslizante en RAM)
 * =====================================================
 * QUÉ: recuerda, por IP, qué pidió en los últimos 2 minutos: cuántas peticiones, de qué tipo y cada cuánto.
 * POR QUÉ: un humano carga una página y luego sus imágenes/CSS/JS; un scraper simple pide solo el HTML,
 *          a ritmo constante y muy rápido. Eso no se ve mirando UNA petición, solo mirando la secuencia.
 *
 * DECISIONES (ver ADR-006 para límites y privacidad):
 *  - Solo RAM, ventana corta: no construimos un historial de personas, y no hay nada que migrar/borrar.
 *  - Tope de claves y de eventos por clave: un atacante NO debe poder agotar la memoria del servidor
 *    mandando peticiones desde millones de IPs (los sistemas de detección también son un blanco).
 *  - Clave = IP. Límite conocido: muchas personas detrás de una misma IP (NAT, oficinas, universidades).
 */
import type { RequestFacts } from '../types.ts';

export type RequestKind = 'html' | 'asset' | 'other';

export interface SeenRequest {
  ts: number;
  kind: RequestKind;
  path: string;
}

const ASSET_RE = /\.(css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf)$/i;
const HTML_RE = /(^\/$|\/[^/.]*$|\.html?$)/; // "/", "/docs/a" (sin extensión) o *.html

export function kindOf(path: string): RequestKind {
  if (ASSET_RE.test(path)) return 'asset';
  if (HTML_RE.test(path) && !path.startsWith('/__vigia/')) return 'html';
  return 'other';
}

export class BehaviorStore {
  private byIp = new Map<string, SeenRequest[]>();
  readonly windowMs: number;
  private maxKeys: number;
  private maxPerKey: number;

  constructor(opts: { windowMs?: number; maxKeys?: number; maxPerKey?: number } = {}) {
    this.windowMs = opts.windowMs ?? 120_000;
    this.maxKeys = opts.maxKeys ?? 5_000;
    this.maxPerKey = opts.maxPerKey ?? 300;
  }

  record(f: Pick<RequestFacts, 'ip' | 'ts' | 'path'>): void {
    const list = this.byIp.get(f.ip) ?? [];
    list.push({ ts: f.ts, kind: kindOf(f.path), path: f.path });
    const cutoff = f.ts - this.windowMs;
    const fresh = list.filter((e) => e.ts >= cutoff).slice(-this.maxPerKey);
    this.byIp.delete(f.ip); // re-insertar mueve la clave al final (orden de inserción = "más reciente")
    this.byIp.set(f.ip, fresh);
    if (this.byIp.size > this.maxKeys) {
      const oldest = this.byIp.keys().next().value;
      if (oldest !== undefined) this.byIp.delete(oldest);
    }
  }

  recent(ip: string, now: number, withinMs = this.windowMs): SeenRequest[] {
    return (this.byIp.get(ip) ?? []).filter((e) => e.ts >= now - withinMs);
  }

  clear(): void {
    this.byIp.clear();
  }
}

/** Datos que el script del navegador (site.js) reporta sobre sí mismo. */
export interface BeaconData {
  at: number;
  webdriver: boolean;
  languages: number;
  plugins: number;
  hardwareConcurrency: number;
  chromeObject: boolean;
}

/** Última baliza recibida por IP (RAM, con tope y expiración). */
export class BeaconStore {
  private byIp = new Map<string, BeaconData>();
  private ttlMs: number;
  private max: number;

  constructor(ttlMs = 30 * 60_000, max = 5_000) {
    this.ttlMs = ttlMs;
    this.max = max;
  }

  set(ip: string, data: BeaconData): void {
    this.byIp.delete(ip);
    this.byIp.set(ip, data);
    if (this.byIp.size > this.max) {
      const oldest = this.byIp.keys().next().value;
      if (oldest !== undefined) this.byIp.delete(oldest);
    }
  }

  get(ip: string, now: number): BeaconData | undefined {
    const b = this.byIp.get(ip);
    return b && now - b.at <= this.ttlMs ? b : undefined;
  }

  clear(): void {
    this.byIp.clear();
  }
}
