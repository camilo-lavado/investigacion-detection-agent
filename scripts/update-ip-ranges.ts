/**
 * ACTUALIZAR LOS RANGOS DE IP DE LOS OPERADORES
 * =============================================
 *   npm run update-ranges
 *
 * Descarga las listas oficiales que publican los operadores y las guarda en data/ip-ranges.json,
 * que el servidor carga al arrancar (IP_RANGES_FILE=data/ip-ranges.json).
 *
 * POR QUÉ UN SCRIPT APARTE: las listas CAMBIAN (OpenAI, Perplexity y Anthropic las actualizan). Hay que
 * refrescarlas con regularidad (cron semanal/diario). Si la descarga falla, se conserva el archivo anterior
 * y se avisa: nunca se escribe una lista vacía (ver ADR-003: sin lista => "no verificable").
 *
 * FUENTES (documentación oficial, consultada el 2026-12-02):
 *   OpenAI     https://developers.openai.com/api/docs/bots   -> openai.com/{gptbot,searchbot,chatgpt-user}.json
 *   Perplexity https://docs.perplexity.ai/guides/bots        -> perplexity.com/{perplexitybot,perplexity-user}.json
 *   Anthropic  https://support.claude.com/en/articles/8896518 (lista de IPs de ClaudeBot/Claude-User/Claude-SearchBot)
 *              https://claude.com/.well-known/sail (navegador alojado "Claude-Agent"; formato SAIL, borrador)
 *
 * LIMITACIONES CONOCIDAS (honestidad):
 *   - No pudimos leer el formato exacto de /.well-known/sail ni la URL directa de la lista de ClaudeBot al investigar.
 *     El script intenta interpretar la respuesta como lista de CIDR; si no es así, avisa. Para Anthropic puedes
 *     guardar la lista a mano en data/manual/anthropic.json (formato {"prefixes":[{"ipv4Prefix":"..."}]} o un arreglo de CIDR).
 *   - Se necesita Node >= 22.21 con NODE_USE_ENV_PROXY=1 si estás detrás de un proxy.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { IpRangeRegistry } from '../src/net/ipRanges.ts';
import type { RangesFile } from '../src/net/ipRanges.ts';

const OUT = 'data/ip-ranges.json';

const DEFAULT_SOURCES: Record<string, string> = {
  'openai-gptbot': 'https://openai.com/gptbot.json',
  'openai-searchbot': 'https://openai.com/searchbot.json',
  'openai-chatgpt-user': 'https://openai.com/chatgpt-user.json',
  'perplexity-bot': 'https://www.perplexity.com/perplexitybot.json',
  'perplexity-user': 'https://www.perplexity.com/perplexity-user.json',
  'anthropic-sail': 'https://claude.com/.well-known/sail',
};

// RANGES_SOURCES permite apuntar a otras URLs (se usa para probar el script con un servidor local).
const SOURCES: Record<string, string> = process.env.RANGES_SOURCES ? (JSON.parse(process.env.RANGES_SOURCES) as Record<string, string>) : DEFAULT_SOURCES;

const previous: RangesFile = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')) as RangesFile) : { version: 1, sets: {} };
const next: RangesFile = { version: 1, sets: { ...previous.sets } };
let failures = 0;

for (const [key, url] of Object.entries(SOURCES)) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cidrs = IpRangeRegistry.parseProviderList(await res.json());
    if (cidrs.length === 0) throw new Error('la respuesta no contiene rangos que entendamos (¿formato distinto?)');
    next.sets[key] = { source: url, fetchedAt: new Date().toISOString(), cidrs };
    console.log(`✔ ${key}: ${cidrs.length} rangos`);
  } catch (err) {
    failures++;
    console.warn(`✘ ${key}: ${(err as Error).message} — se conserva la versión anterior (${previous.sets[key]?.cidrs.length ?? 0} rangos)`);
  }
}

// Listas manuales: data/manual/<clave>.json (p. ej. anthropic.json)
if (existsSync('data/manual')) {
  for (const f of readdirSync('data/manual').filter((n) => n.endsWith('.json'))) {
    const key = f.replace(/\.json$/, '');
    const cidrs = IpRangeRegistry.parseProviderList(JSON.parse(readFileSync(`data/manual/${f}`, 'utf8')));
    if (cidrs.length) { next.sets[key] = { source: `manual:${f}`, fetchedAt: new Date().toISOString(), cidrs }; console.log(`✔ ${key} (manual): ${cidrs.length} rangos`); }
  }
}

if (Object.keys(next.sets).length === 0) {
  console.error('\nNo se obtuvo ninguna lista: NO se escribe archivo (sin lista => los bots quedan "no verificables", ver ADR-003).');
  process.exit(1);
}
mkdirSync('data', { recursive: true });
writeFileSync(OUT, JSON.stringify(next, null, 2));
console.log(`\nGuardado en ${OUT}. Arranca con: IP_RANGES_FILE=${OUT} npm start`);
if (!next.sets['anthropic']) console.log('ℹ Falta la clave "anthropic" (ClaudeBot/Claude-User/Claude-SearchBot): guarda su lista en data/manual/anthropic.json.');
process.exit(failures === Object.keys(SOURCES).length ? 1 : 0);
