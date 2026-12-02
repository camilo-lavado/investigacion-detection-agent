/**
 * WEB BOT AUTH — IDENTIDAD CRIPTOGRÁFICA PARA BOTS
 * ================================================
 * QUÉ: el bot FIRMA cada petición con una clave privada (Ed25519). Tú verificas la firma con la clave
 *      pública que el operador publica. Si la firma es válida, la identidad es MATEMÁTICAMENTE cierta:
 *      no se puede imitar copiando un User-Agent ni usando una IP prestada.
 * ESTÁNDARES: HTTP Message Signatures (RFC 9421) + borrador IETF "Web Bot Auth"
 *      (draft-ietf-webbotauth-httpsig-protocol) impulsado por Cloudflare y Google. Aún es BORRADOR.
 *
 * Las 3 cabeceras (ejemplo):
 *   Signature-Agent: "https://agente.ejemplo"                 <- quién es (dónde está su directorio de claves)
 *   Signature-Input: sig1=("@authority" "signature-agent");created=1700000000;expires=1700000300;
 *                    keyid="<huella JWK>";alg="ed25519";nonce="<aleatorio>";tag="web-bot-auth"
 *   Signature:       sig1=:<firma en base64>:
 *
 * QUÉ SE FIRMA (la "signature base"): una lista de líneas `"componente": valor` + la línea
 * `"@signature-params": <lo mismo que Signature-Input sin la etiqueta>`. Cualquier cambio (otro host, otra
 * firma, otro orden) cambia los bytes y la verificación falla.
 *
 * ALCANCE DE ESTA IMPLEMENTACIÓN (a propósito mínima, para estudiarla entera):
 *   - una sola firma por petición, algoritmo ed25519, componentes: @authority, @method, @path, signature-agent, y cabeceras simples.
 *   - las claves vienen de una LISTA DE AGENTES DE CONFIANZA configurada por ti (ADR-004). No descargamos
 *     directorios de claves de URLs arbitrarias: sería un SSRF (hacer que TU servidor visite URLs elegidas por un atacante).
 *   - defensa contra REPLAY: ventana de tiempo corta (created/expires) + caché de nonces ya vistos.
 */
import { createHash, createPublicKey, generateKeyPairSync, sign, verify, randomBytes } from 'node:crypto';
import type { JsonWebKey, KeyObject } from 'node:crypto';
import type { RequestFacts } from '../types.ts';

export type Ed25519Jwk = JsonWebKey & { kty: 'OKP'; crv: 'Ed25519'; x: string };

/** Huella JWK (RFC 7638): hash de la clave pública en su forma canónica. Es el `keyid` de la firma. */
export function jwkThumbprint(jwk: { x: string }): string {
  const canonical = `{"crv":"Ed25519","kty":"OKP","x":"${jwk.x}"}`;
  return createHash('sha256').update(canonical).digest('base64url');
}

// ---------------------------------------------------------------------------------------------------
// Resolución de claves: "dado este agente y este keyid, ¿qué clave pública es?"
// ---------------------------------------------------------------------------------------------------
export interface KeyResolver {
  resolve(signatureAgent: string | undefined, keyid: string): Ed25519Jwk | undefined;
  /** Agentes que conocemos (para mostrar en el laboratorio). */
  agents(): string[];
}

/** Lista blanca estática: { "https://agente.ejemplo": [jwk, jwk…] }. */
export class AllowlistKeyResolver implements KeyResolver {
  private byAgent = new Map<string, Ed25519Jwk[]>();
  constructor(trusted: Record<string, Ed25519Jwk[]> = {}) {
    for (const [agent, keys] of Object.entries(trusted)) this.byAgent.set(agent, keys);
  }
  resolve(agent: string | undefined, keyid: string): Ed25519Jwk | undefined {
    if (!agent) return undefined;
    return this.byAgent.get(agent)?.find((k) => jwkThumbprint(k) === keyid);
  }
  agents(): string[] {
    return [...this.byAgent.keys()];
  }
}

// ---------------------------------------------------------------------------------------------------
// Anti-replay
// ---------------------------------------------------------------------------------------------------
/** Recuerda nonces hasta que expiren. Sin esto, alguien que capture UNA petición firmada podría repetirla. */
export class NonceCache {
  private seen = new Map<string, number>();
  /** @returns true si es la primera vez que se ve (y lo registra). */
  claim(nonce: string, expiresAtMs: number, nowMs: number): boolean {
    for (const [n, exp] of this.seen) if (exp < nowMs) this.seen.delete(n); // limpieza perezosa
    if (this.seen.has(nonce)) return false;
    if (this.seen.size > 10_000) return true; // tope de memoria: mejor dejar pasar que crecer sin límite
    this.seen.set(nonce, expiresAtMs);
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------
// Parseo de Signature-Input (solo la forma que usa Web Bot Auth)
// ---------------------------------------------------------------------------------------------------
export interface ParsedSignatureInput {
  label: string;
  components: string[];
  /** Lo que va después de "label=": se usa TAL CUAL en la línea @signature-params. */
  paramsRaw: string;
  params: Record<string, string | number>;
}

export function parseSignatureInput(header: string): ParsedSignatureInput | null {
  const m = /^\s*([A-Za-z0-9_-]+)=(\(([^)]*)\)(.*))$/.exec(header);
  if (!m) return null;
  const [, label, paramsRaw, inner = '', rest = ''] = m;
  if (!label || !paramsRaw) return null;
  const components = [...inner.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
  const params: Record<string, string | number> = {};
  for (const part of rest.split(';').map((s) => s.trim()).filter(Boolean)) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq);
    const raw = part.slice(eq + 1);
    params[k] = raw.startsWith('"') ? raw.replace(/^"|"$/g, '') : Number(raw);
  }
  return { label, components, paramsRaw, params };
}

function parseSignatureValue(header: string, label: string): Buffer | null {
  const m = new RegExp(`(?:^|,)\\s*${label}=:([A-Za-z0-9+/=_-]+):`).exec(header);
  return m?.[1] ? Buffer.from(m[1], 'base64') : null;
}

function componentValue(name: string, facts: Pick<RequestFacts, 'host' | 'method' | 'path' | 'headers'>): string | undefined {
  switch (name) {
    case '@authority': return facts.host;
    case '@method': return facts.method.toUpperCase();
    case '@path': return facts.path;
    default: return facts.headers[name]?.trim();
  }
}

/** Construye los bytes exactos que se firman (RFC 9421 §2.5, versión reducida). */
export function buildSignatureBase(
  components: string[],
  facts: Pick<RequestFacts, 'host' | 'method' | 'path' | 'headers'>,
  paramsRaw: string,
): string | null {
  const lines: string[] = [];
  for (const c of components) {
    const v = componentValue(c, facts);
    if (v === undefined) return null; // un componente declarado que no existe => firma inválida
    lines.push(`"${c}": ${v}`);
  }
  lines.push(`"@signature-params": ${paramsRaw}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------
// Verificación
// ---------------------------------------------------------------------------------------------------
export type WbaStatus = 'absent' | 'valid' | 'invalid' | 'untrusted-agent';

export interface WbaResult {
  status: WbaStatus;
  reason: string;
  agent?: string;
  keyid?: string;
}

export interface VerifyOptions {
  now: number; // ms
  maxLifetimeSec: number; // tope de (expires - created): firmas de vida corta limitan el daño de un robo
  skewSec: number; // tolerancia de relojes desincronizados
}

export const DEFAULT_VERIFY: Omit<VerifyOptions, 'now'> = { maxLifetimeSec: 3600, skewSec: 30 };

export function verifyWebBotAuth(
  facts: Pick<RequestFacts, 'host' | 'method' | 'path' | 'headers'>,
  keys: KeyResolver,
  nonces: NonceCache,
  opts: VerifyOptions,
): WbaResult {
  const sigInputH = facts.headers['signature-input'];
  const sigH = facts.headers['signature'];
  if (!sigInputH || !sigH) return { status: 'absent', reason: 'La petición no trae Signature / Signature-Input.' };

  const agent = facts.headers['signature-agent']?.replace(/^"|"$/g, '');
  const parsed = parseSignatureInput(sigInputH);
  if (!parsed) return { status: 'invalid', reason: 'Signature-Input mal formado.', agent };

  const p = parsed.params;
  const keyid = typeof p.keyid === 'string' ? p.keyid : undefined;
  const created = typeof p.created === 'number' ? p.created : undefined;
  const expires = typeof p.expires === 'number' ? p.expires : undefined;
  const nonce = typeof p.nonce === 'string' ? p.nonce : undefined;
  const fail = (reason: string): WbaResult => ({ status: 'invalid', reason, agent, keyid });

  if (p.tag !== 'web-bot-auth') return fail('El parámetro tag no es "web-bot-auth".');
  if (p.alg !== undefined && p.alg !== 'ed25519') return fail(`Algoritmo no soportado: ${String(p.alg)}.`);
  if (!keyid || created === undefined || expires === undefined) return fail('Faltan keyid/created/expires.');

  // Qué DEBE cubrir la firma. Si no cubre el host, una firma capturada serviría contra cualquier otro sitio.
  if (!parsed.components.includes('@authority')) return fail('La firma no cubre @authority (se podría reutilizar en otro sitio).');
  if (facts.headers['signature-agent'] && !parsed.components.includes('signature-agent')) {
    return fail('La firma no cubre la cabecera signature-agent (se podría cambiar la identidad declarada).');
  }

  const nowSec = Math.floor(opts.now / 1000);
  if (created > nowSec + opts.skewSec) return fail('created está en el futuro.');
  if (expires < nowSec - opts.skewSec) return fail('La firma expiró.');
  if (expires - created > opts.maxLifetimeSec) return fail('La vida de la firma excede el máximo permitido.');

  const jwk = keys.resolve(agent, keyid);
  if (!jwk) return { status: 'untrusted-agent', reason: `El agente ${agent ?? '(sin Signature-Agent)'} / keyid no está en la lista de confianza.`, agent, keyid };

  const base = buildSignatureBase(parsed.components, facts, parsed.paramsRaw);
  const signature = parseSignatureValue(sigH, parsed.label);
  if (!base || !signature) return fail('No se pudo reconstruir la base de firma o leer la firma.');

  let publicKey: KeyObject;
  try {
    publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  } catch {
    return fail('Clave pública inválida en el directorio.');
  }
  if (!verify(null, Buffer.from(base), publicKey, signature)) return fail('La firma NO coincide con el contenido (alterado, otro host o clave equivocada).');

  // Solo después de verificar la firma consumimos el nonce (si no, un atacante podría "quemar" nonces ajenos).
  if (nonce && !nonces.claim(nonce, expires * 1000, opts.now)) return fail('Nonce repetido: esta petición firmada ya se usó (replay).');

  return { status: 'valid', reason: 'Firma Ed25519 válida, vigente y con nonce nuevo.', agent, keyid };
}

// ---------------------------------------------------------------------------------------------------
// Firmador (lo usa el simulador y las pruebas: representa al "bot")
// ---------------------------------------------------------------------------------------------------
export interface BotKeyPair {
  agent: string;
  jwk: Ed25519Jwk;
  privateKey: KeyObject;
  keyid: string;
}

export function generateBotKeyPair(agent: string): BotKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const jwk = publicKey.export({ format: 'jwk' }) as Ed25519Jwk;
  return { agent, jwk, privateKey, keyid: jwkThumbprint(jwk) };
}

export interface SignOptions {
  host: string;
  method: string;
  path: string;
  created: number; // segundos
  expires: number; // segundos
  nonce?: string;
  /** Componentes a firmar (por defecto @authority + signature-agent). Las pruebas lo cambian para simular firmas mal hechas. */
  components?: string[];
}

/** Devuelve las 3 cabeceras que el bot debe enviar. */
export function signRequest(bot: BotKeyPair, o: SignOptions): Record<string, string> {
  const agentHeader = `"${bot.agent}"`;
  const nonce = o.nonce ?? randomBytes(24).toString('base64');
  const components = o.components ?? ['@authority', 'signature-agent'];
  const paramsRaw =
    `(${components.map((c) => `"${c}"`).join(' ')});created=${o.created};expires=${o.expires};` +
    `keyid="${bot.keyid}";alg="ed25519";nonce="${nonce}";tag="web-bot-auth"`;
  const base = buildSignatureBase(components, { host: o.host, method: o.method, path: o.path, headers: { 'signature-agent': agentHeader } }, paramsRaw)!;
  const signature = sign(null, Buffer.from(base), bot.privateKey).toString('base64');
  return {
    'signature-agent': agentHeader,
    'signature-input': `sig1=${paramsRaw}`,
    signature: `sig1=:${signature}:`,
  };
}
