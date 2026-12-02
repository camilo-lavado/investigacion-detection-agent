/**
 * SEÑALES DE IDENTIDAD (¿quién dice ser, y se puede comprobar?)
 * ============================================================
 * Tres capas, de la más débil a la más fuerte:
 *   1. uaDeclared     -> el User-Agent (texto libre: cualquiera lo escribe)
 *   2. ipVerification -> la IP de origen está en los rangos que el operador publica (o DNS inverso confirmado)
 *   3. webBotAuth     -> firma criptográfica de la petición
 * Cada capa puede SUBIR la confianza (claimed -> network -> cryptographic) o DESMENTIR a la anterior (spoofed).
 */
import { matchHttpLibrary } from '../catalog/bots.ts';
import { verifyFcrDns } from '../net/dns.ts';
import { DEFAULT_VERIFY, verifyWebBotAuth } from '../crypto/webBotAuth.ts';
import type { Signal } from '../engine/context.ts';

// ---------------------------------------------------------------------------------------------------
export const uaDeclared: Signal = ({ claimed, userAgent }) => {
  const base = {
    id: 'ua-declared',
    title: 'User-Agent declarado',
    why: 'Los operadores serios se identifican en el User-Agent para que los dueños de sitios puedan permitirlos o bloquearlos.',
    limits: 'Es texto libre: cualquiera puede copiar "GPTBot". Por sí solo NO prueba nada; solo dice quién AFIRMA ser.',
  };
  if (claimed) {
    return {
      ...base, fired: true, weight: 40,
      evidence: `Dice ser ${claimed.token} (${claimed.operator}, ${claimed.category}).`,
      identity: { level: 'claimed', bot: claimed, label: `${claimed.token} (${claimed.operator})`, detail: 'Identidad declarada, sin comprobar.' },
    };
  }
  const lib = matchHttpLibrary(userAgent);
  if (lib) {
    return { ...base, fired: true, weight: 35, evidence: `User-Agent de librería HTTP (“${lib}”): un navegador de persona no se presenta así.` };
  }
  if (!userAgent) {
    return { ...base, fired: true, weight: 30, evidence: 'No envía User-Agent: los navegadores siempre lo envían.' };
  }
  return { ...base, fired: false, weight: 0, evidence: 'Sin coincidencias con bots conocidos ni librerías HTTP.' };
};

// ---------------------------------------------------------------------------------------------------
export const ipVerification: Signal = async ({ claimed, facts, deps }) => {
  const base = {
    id: 'ip-verification',
    title: 'Verificación de origen (IP / DNS inverso)',
    why: 'Los grandes operadores publican desde qué direcciones salen sus bots. Si el User-Agent dice GPTBot Y la IP está en su lista, la identidad es creíble; si no, es suplantación.',
    limits: 'Las listas cambian (hay que refrescarlas). Un bot "sigiloso" no se declara, así que no hay nada que verificar. Y si el servidor está detrás de un proxy mal configurado, la IP que ves puede no ser la real.',
  };
  if (!claimed) return { ...base, fired: false, weight: 0, evidence: 'No hay identidad declarada que verificar.' };
  const v = claimed.verification;

  if (v.kind === 'none') {
    return { ...base, fired: false, weight: 0, evidence: `${claimed.operator} no publica forma de verificar ${claimed.token}: solo se puede bloquear o permitir por User-Agent (sin garantía).` };
  }

  if (v.kind === 'ip-ranges') {
    if (!deps.ipRanges.has(v.key)) {
      return { ...base, fired: false, weight: 0, evidence: `No hay rangos cargados para “${v.key}” → NO verificable (por diseño nunca se asume "verificado"). Ejecuta \`npm run update-ranges\`.` };
    }
    const info = deps.ipRanges.describe(v.key);
    if (deps.ipRanges.contains(v.key, facts.ip)) {
      return {
        ...base, fired: true, weight: 60,
        evidence: `${facts.ip} está dentro de los rangos publicados (“${v.key}”, ${info?.count} rangos${info?.fixture ? ', FIXTURE de laboratorio' : ''}).`,
        identity: { level: 'network', bot: claimed, label: `${claimed.token} (${claimed.operator})`, detail: 'User-Agent + IP coinciden con lo que publica el operador.' },
      };
    }
    return {
      ...base, fired: true, weight: 30,
      evidence: `Dice ser ${claimed.token} pero ${facts.ip} NO está en los rangos publicados → suplantación.`,
      identity: { level: 'spoofed', bot: claimed, label: `${claimed.token} (suplantado)`, detail: 'El User-Agent no coincide con el origen de red.' },
    };
  }

  // v.kind === 'rdns'
  const r = await verifyFcrDns(facts.ip, v.suffixes, deps.dns);
  if (r.ok) {
    return {
      ...base, fired: true, weight: 60, evidence: r.reason,
      identity: { level: 'network', bot: claimed, label: `${claimed.token} (${claimed.operator})`, detail: 'DNS inverso confirmado.' },
    };
  }
  return {
    ...base, fired: true, weight: 30, evidence: `DNS inverso NO confirma: ${r.reason}`,
    identity: { level: 'spoofed', bot: claimed, label: `${claimed.token} (suplantado)`, detail: r.reason },
  };
};

// ---------------------------------------------------------------------------------------------------
export const webBotAuth: Signal = ({ facts, deps }) => {
  const base = {
    id: 'web-bot-auth',
    title: 'Firma criptográfica (Web Bot Auth)',
    why: 'Es la única capa que NO se puede imitar copiando cabeceras ni prestando IPs: demuestra posesión de una clave privada.',
    limits: 'Aún es un borrador del IETF y casi ningún agente firma hoy. Solo identifica a quien QUIERE ser identificado, y solo confías en los agentes que TÚ agregaste a la lista de confianza.',
  };
  const r = verifyWebBotAuth(facts, deps.keys, deps.nonces, { ...DEFAULT_VERIFY, now: deps.now() });
  switch (r.status) {
    case 'absent':
      return { ...base, fired: false, weight: 0, evidence: r.reason };
    case 'valid':
      return {
        ...base, fired: true, weight: 60, evidence: `${r.reason} Agente: ${r.agent}.`,
        identity: { level: 'cryptographic', label: r.agent ?? 'agente firmado', detail: `Firma válida de ${r.agent}.` },
      };
    case 'untrusted-agent':
      return { ...base, fired: true, weight: 5, evidence: `Trae firma pero ${r.reason}`, data: { status: r.status } };
    default:
      return { ...base, fired: true, weight: 25, evidence: `Firma presente pero INVÁLIDA: ${r.reason}`, data: { status: r.status } };
  }
};
