/**
 * EL MOTOR: JUNTA LA EVIDENCIA Y LLEGA A UNA CONCLUSIÓN
 * =====================================================
 * Flujo (todo lo demás del proyecto existe para alimentar o consumir esto):
 *
 *   petición ──► [señales] ──► identidad + puntaje ──► veredicto + severidad ──► (alerta / aviso / bloqueo)
 *
 * DECISIONES (detalle en docs/decisiones/):
 *  - Dos conclusiones separadas: IDENTIDAD (quién dice ser y cuán comprobado) y PUNTAJE (qué tan automatizado parece).
 *  - Las señales NO deciden; solo aportan evidencia con peso. Así una señal débil nunca condena sola,
 *    y es fácil agregar o quitar señales sin tocar el resto.
 *  - Un bot verificado (GPTBot desde su IP) NO es "peligroso" automáticamente: la severidad depende de su
 *    categoría (entrenamiento ≠ búsqueda ≠ pedido por una persona).
 *  - "likely-human" NO significa "es humano": significa "no encontramos indicios". Un agente con navegador
 *    real puede caer ahí, y el laboratorio lo demuestra (escenario `real-browser-agent`).
 */
import { randomUUID } from 'node:crypto';
import { matchBot } from '../catalog/bots.ts';
import { SEVERITY_ORDER } from '../config.ts';
import { maskIp } from '../net/cidr.ts';
import type { Assessment, Identity, IdentityLevel, RequestFacts, Severity, SignalResult, Verdict } from '../types.ts';
import type { Deps, Signal } from './context.ts';
import { ipVerification, uaDeclared, webBotAuth } from '../signals/identity.ts';
import { behavior, clientJs, headerConsistency, honeypot, machineResource } from '../signals/traffic.ts';

/** Orden de ejecución = orden en que aparecen en el panel. */
export const SIGNALS: Signal[] = [uaDeclared, ipVerification, webBotAuth, headerConsistency, machineResource, honeypot, behavior, clientJs];

/** Umbrales del puntaje (0-100). Ajustables; ver docs/GUIA-DE-ESTUDIO.md, ejercicio de calibración. */
export const THRESHOLDS = { automated: 60, suspicious: 30 };

const IDENTITY_RANK: Record<IdentityLevel, number> = { cryptographic: 5, network: 4, spoofed: 3, claimed: 2, none: 0 };

function strongestIdentity(results: SignalResult[]): Identity {
  let best: Identity = { level: 'none', detail: 'Sin identidad declarada.' };
  for (const r of results) {
    if (r.identity && IDENTITY_RANK[r.identity.level] > IDENTITY_RANK[best.level]) best = r.identity;
  }
  return best;
}

export function verdictFor(identity: Identity, score: number): Verdict {
  if (identity.level === 'cryptographic' || identity.level === 'network') return 'verified-agent';
  if (identity.level === 'spoofed') return 'spoofed-agent';
  if (identity.level === 'claimed') return 'unverified-agent';
  if (score >= THRESHOLDS.automated) return 'likely-automated';
  if (score >= THRESHOLDS.suspicious) return 'suspicious';
  return 'likely-human';
}

const maxSeverity = (a: Severity, b: Severity): Severity => (SEVERITY_ORDER[a] >= SEVERITY_ORDER[b] ? a : b);

export function severityFor(verdict: Verdict, identity: Identity, signals: SignalResult[]): Severity {
  let sev: Severity;
  switch (verdict) {
    case 'verified-agent': sev = identity.bot?.category === 'training' ? 'warn' : 'info'; break;
    case 'spoofed-agent': sev = 'high'; break;
    case 'unverified-agent': sev = 'warn'; break;
    case 'likely-automated': sev = 'warn'; break;
    case 'suspicious': sev = 'info'; break;
    default: sev = 'none';
  }
  // Tocar un canario escala la severidad: el "hidden" viola robots.txt; el de llms.txt prueba que leyó el contenido.
  const hp = signals.find((s) => s.id === 'honeypot' && s.fired);
  if (hp) sev = maxSeverity(sev, hp.data?.surface === 'hidden' ? 'high' : 'warn');
  return sev;
}

export async function analyze(facts: RequestFacts, deps: Deps): Promise<Assessment> {
  // EFECTO SECUNDARIO a propósito: registrar esta petición ANTES de evaluar, para que `behavior` la cuente.
  deps.behavior.record(facts);

  const userAgent = facts.headers['user-agent'] ?? '';
  const ctx = { facts, deps, userAgent, claimed: matchBot(userAgent) };
  const signals = await Promise.all(SIGNALS.map((s) => s(ctx)));

  const identity = strongestIdentity(signals);
  const score = Math.max(0, Math.min(100, signals.reduce((sum, s) => sum + (s.fired ? s.weight : 0), 0)));
  const verdict = verdictFor(identity, score);
  const severity = severityFor(verdict, identity, signals);

  return {
    id: randomUUID(),
    at: facts.ts,
    request: {
      method: facts.method,
      path: facts.path,
      host: facts.host,
      // Privacidad por defecto: en producción las IP se guardan enmascaradas (ADR-006).
      ip: deps.config.logIpMode === 'full' ? facts.ip : maskIp(facts.ip),
      userAgent,
    },
    signals,
    identity,
    score,
    verdict,
    severity,
  };
}
