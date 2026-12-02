/**
 * REGISTRO DE RANGOS DE IP PUBLICADOS POR LOS OPERADORES
 * ======================================================
 * QUÉ: guarda, por operador, la lista de CIDR que ese operador declara como suya.
 * POR QUÉ: es lo que permite pasar de "dice ser GPTBot" a "ES GPTBot" (verificación de red).
 *
 * DECISIÓN CLAVE (ADR-003): si NO hay rangos cargados para un bot, el resultado es "no verificable",
 * NUNCA "verificado". Fallar hacia la desconfianza evita que un archivo vacío o una descarga fallida
 * convierta a todos en "bots de confianza".
 *
 * Formatos que entiende `parseProviderList` (el que publica OpenAI/Perplexity):
 *   { "creationTime": "...", "prefixes": [ { "ipv4Prefix": "132.196.86.0/24" }, { "ipv6Prefix": "..." } ] }
 * y también una lista simple de strings CIDR.
 *
 * El formato de Anthropic para `Claude-Agent` (/.well-known/sail, borrador draft-kelley-webbotauth-sail-00)
 * no pudimos leerlo en la investigación: el script `update-ip-ranges` lo trata como "mejor esfuerzo".
 */
import { readFileSync } from 'node:fs';
import { cidrContains, parseCidr } from './cidr.ts';
import type { Cidr } from './cidr.ts';

export interface RangeSetInfo {
  key: string;
  count: number;
  source?: string;
  fetchedAt?: string;
  fixture?: boolean;
}

interface RangeSet extends RangeSetInfo {
  cidrs: Cidr[];
}

export interface RangesFile {
  version: 1;
  sets: Record<string, { source?: string; fetchedAt?: string; fixture?: boolean; cidrs: string[] }>;
}

export class IpRangeRegistry {
  private sets = new Map<string, RangeSet>();

  add(key: string, cidrTexts: string[], meta: { source?: string; fetchedAt?: string; fixture?: boolean } = {}): void {
    const cidrs = cidrTexts.map(parseCidr).filter((c): c is Cidr => c !== null);
    this.sets.set(key, { key, cidrs, count: cidrs.length, ...meta });
  }

  /** ¿Tenemos una lista NO vacía para esta clave? Si no, no se puede verificar. */
  has(key: string): boolean {
    return (this.sets.get(key)?.cidrs.length ?? 0) > 0;
  }

  contains(key: string, ip: string): boolean {
    return this.sets.get(key)?.cidrs.some((c) => cidrContains(c, ip)) ?? false;
  }

  describe(key: string): RangeSetInfo | undefined {
    const s = this.sets.get(key);
    if (!s) return undefined;
    const { cidrs: _omit, ...info } = s;
    return info;
  }

  list(): RangeSetInfo[] {
    return [...this.sets.keys()].map((k) => this.describe(k)!).filter(Boolean);
  }

  static fromFile(path: string): IpRangeRegistry {
    const json = JSON.parse(readFileSync(path, 'utf8')) as RangesFile;
    return IpRangeRegistry.fromJson(json);
  }

  static fromJson(json: RangesFile): IpRangeRegistry {
    const reg = new IpRangeRegistry();
    for (const [key, set] of Object.entries(json.sets ?? {})) reg.add(key, set.cidrs, set);
    return reg;
  }

  /** Extrae los CIDR de la respuesta de un operador (ver formatos arriba). */
  static parseProviderList(json: unknown): string[] {
    if (Array.isArray(json)) return json.filter((x): x is string => typeof x === 'string');
    const prefixes = (json as { prefixes?: unknown })?.prefixes;
    if (!Array.isArray(prefixes)) return [];
    const out: string[] = [];
    for (const p of prefixes as Record<string, unknown>[]) {
      const v = p.ipv4Prefix ?? p.ipv6Prefix ?? p.cidr;
      if (typeof v === 'string') out.push(v);
    }
    return out;
  }
}

/**
 * Rangos de DEMOSTRACIÓN para el modo laboratorio. Usan direcciones reservadas para documentación
 * (RFC 5737: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) para que sea imposible confundirlas con IPs reales.
 * NO son los rangos reales de OpenAI/Anthropic/Perplexity: esos se descargan con `npm run update-ranges`.
 */
export function labFixtureRanges(): IpRangeRegistry {
  const reg = new IpRangeRegistry();
  const meta = { source: 'FIXTURE de laboratorio (RFC 5737)', fixture: true };
  for (const k of ['openai-gptbot', 'openai-searchbot', 'openai-chatgpt-user']) reg.add(k, ['203.0.113.0/24'], meta);
  reg.add('anthropic', ['198.51.100.0/25'], meta);
  reg.add('anthropic-sail', ['198.51.100.128/25'], meta);
  for (const k of ['perplexity-bot', 'perplexity-user']) reg.add(k, ['192.0.2.0/24'], meta);
  return reg;
}
