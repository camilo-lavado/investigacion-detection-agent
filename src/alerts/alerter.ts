/**
 * ALERTAS: AVISAR AL DUEÑO SIN ABRUMARLO
 * ======================================
 * Esta es la parte que responde a "se alertará al dueño de la página". Tres decisiones de diseño:
 *
 *  1. UMBRAL de severidad: no todo merece un mensaje. Por defecto solo `warn` y `high`.
 *  2. ENFRIAMIENTO (cooldown) por clave: GPTBot puede pedir 4.000 páginas; 4.000 correos = alguien silencia el
 *     canal y nunca más se entera de nada ("fatiga de alertas"). Se alerta una vez por (veredicto + identidad
 *     + severidad) cada N minutos. Si la severidad SUBE, la clave cambia y sí se vuelve a avisar.
 *  3. SINKS intercambiables (consola, archivo, webhook): la lógica de "cuándo avisar" está separada de "por dónde".
 */
import { appendFileSync } from 'node:fs';
import { SEVERITY_ORDER } from '../config.ts';
import type { Assessment, Severity } from '../types.ts';

export interface AlertMessage {
  severity: Severity;
  title: string;
  text: string;
  assessment: Assessment;
}

export interface AlertSink {
  name: string;
  send(msg: AlertMessage): Promise<void>;
}

export type AlertStatus = 'sent' | 'below-threshold' | 'suppressed-cooldown';
export interface AlertOutcome {
  status: AlertStatus;
  sinks: string[];
  key?: string;
}

const VERDICT_ES: Record<Assessment['verdict'], string> = {
  'verified-agent': 'Agente de IA verificado',
  'spoofed-agent': 'Suplantación de agente',
  'unverified-agent': 'Agente de IA declarado (no verificable)',
  'likely-automated': 'Visitante automatizado probable',
  suspicious: 'Visitante sospechoso',
  'likely-human': 'Visitante probablemente humano',
};

export function describe(a: Assessment): AlertMessage {
  const who = a.identity.label ?? a.request.userAgent.slice(0, 60) ?? 'desconocido';
  const fired = a.signals.filter((s) => s.fired && s.weight > 0).sort((x, y) => y.weight - x.weight).slice(0, 3);
  const tag = a.severity === 'high' ? 'ALTO' : a.severity === 'warn' ? 'AVISO' : 'INFO';
  return {
    severity: a.severity,
    title: `[${tag}] ${VERDICT_ES[a.verdict]}: ${who}`,
    text:
      `[${tag}] ${VERDICT_ES[a.verdict]}: ${who}\n` +
      `Pidió ${a.request.method} ${a.request.path} desde ${a.request.ip} · puntaje ${a.score}/100\n` +
      fired.map((s) => `• ${s.title}: ${s.evidence}`).join('\n'),
    assessment: a,
  };
}

export class ConsoleSink implements AlertSink {
  name = 'consola';
  async send(msg: AlertMessage): Promise<void> {
    console.log(`\n🔔 ${msg.text}\n`);
  }
}

/** Una línea JSON por alerta: fácil de leer con `jq` o de importar a una hoja de cálculo. */
export class JsonlFileSink implements AlertSink {
  name: string;
  private path: string;
  constructor(path: string) {
    this.path = path;
    this.name = `archivo:${path}`;
  }
  async send(msg: AlertMessage): Promise<void> {
    appendFileSync(this.path, `${JSON.stringify({ at: new Date().toISOString(), severity: msg.severity, title: msg.title, assessment: msg.assessment })}\n`);
  }
}

/**
 * Webhook compatible con Slack (`text`) y Discord (`content`). Sin reintentos a propósito: una alerta que
 * tarda no debe frenar la respuesta al visitante (se dispara "y se olvida", con tiempo máximo de 3 s).
 * Telegram necesita otro formato (chat_id + text): sería un sink nuevo de 10 líneas.
 */
export class WebhookSink implements AlertSink {
  name = 'webhook';
  private url: string;
  constructor(url: string) {
    this.url = url;
  }
  async send(msg: AlertMessage): Promise<void> {
    const body = JSON.stringify({ text: msg.text, content: msg.text });
    await fetch(this.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(3000) });
  }
}

/** Guarda las alertas en memoria (las usa el panel del laboratorio y las pruebas). */
export class MemorySink implements AlertSink {
  name = 'memoria';
  readonly sent: AlertMessage[] = [];
  async send(msg: AlertMessage): Promise<void> {
    this.sent.push(msg);
    if (this.sent.length > 200) this.sent.shift();
  }
}

export interface AlerterOptions {
  sinks: AlertSink[];
  minSeverity: Severity;
  cooldownMs: number;
  now: () => number;
}

export class Alerter {
  private opts: AlerterOptions;
  private lastSent = new Map<string, number>();

  constructor(opts: AlerterOptions) {
    this.opts = opts;
  }

  /**
   * Decide SI se alerta (umbral + enfriamiento) y marca el enfriamiento. Es SÍNCRONO a propósito:
   * el servidor lo usa en la ruta de la petición sin esperar a ningún webhook (ver `deliver`).
   */
  decide(a: Assessment): AlertOutcome {
    if (SEVERITY_ORDER[a.severity] < SEVERITY_ORDER[this.opts.minSeverity] || a.severity === 'none') {
      return { status: 'below-threshold', sinks: [] };
    }
    const key = `${a.verdict}|${a.identity.label ?? a.request.ip}|${a.severity}`;
    const now = this.opts.now();
    const last = this.lastSent.get(key);
    if (last !== undefined && now - last < this.opts.cooldownMs) return { status: 'suppressed-cooldown', sinks: [], key };

    this.lastSent.set(key, now);
    if (this.lastSent.size > 1_000) for (const [k, t] of this.lastSent) if (now - t > this.opts.cooldownMs) this.lastSent.delete(k);
    return { status: 'sent', sinks: this.opts.sinks.map((s) => s.name), key };
  }

  /**
   * Entrega el mensaje a todos los destinos. El servidor lo llama SIN await: una alerta lenta
   * (p. ej. un webhook caído) jamás debe retrasar la respuesta al visitante.
   * Cada destino se prueba por separado: si el webhook falla, la consola y el archivo igual se enteran.
   */
  async deliver(a: Assessment): Promise<string[]> {
    const msg = describe(a);
    const delivered: string[] = [];
    await Promise.all(
      this.opts.sinks.map(async (s) => {
        try {
          await s.send(msg);
          delivered.push(s.name);
        } catch (err) {
          console.error(`[alerta] el destino ${s.name} falló:`, (err as Error).message);
        }
      }),
    );
    return delivered;
  }

  /** Versión cómoda para pruebas: decide y espera la entrega. */
  async handle(a: Assessment): Promise<AlertOutcome> {
    const outcome = this.decide(a);
    if (outcome.status === 'sent') outcome.sinks = await this.deliver(a);
    return outcome;
  }

  /** Para reiniciar el enfriamiento (botón "reiniciar" del laboratorio). */
  reset(): void {
    this.lastSent.clear();
  }
}
