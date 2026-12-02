/**
 * SIMULADOR
 * =========
 * Ejecuta un escenario como PETICIONES HTTP REALES contra el propio servidor (no llama funciones internas).
 * Así lo que ves en el laboratorio es lo mismo que vería un sitio en producción.
 *
 * Usamos `node:http` en vez de `fetch` porque `fetch` agrega cabeceras por su cuenta (accept-language: *,
 * sec-fetch-mode: cors…) y contaminaría escenarios que dependen de las cabeceras EXACTAS.
 */
import { request } from 'node:http';
import type { App } from '../app.ts';
import { signRequest } from '../crypto/webBotAuth.ts';
import type { Assessment, Headers } from '../types.ts';
import type { EventRecord } from '../store/eventStore.ts';
import type { Scenario, Step } from './scenarios.ts';

export interface HttpResult {
  status: number;
  headers: Headers;
  body: string;
}

export function httpRequest(port: number, method: string, path: string, headers: Headers, body?: string): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: body ? { ...headers, 'content-length': String(Buffer.byteLength(body)) } : headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const h: Headers = {};
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) h[k] = Array.isArray(v) ? v.join(', ') : v;
        resolve({ status: res.statusCode ?? 0, headers: h, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

export interface StepOutcome {
  label: string;
  method: string;
  path: string;
  status: number;
  event?: EventRecord;
}

export interface ScenarioRun {
  scenarioId: string;
  ip: string;
  steps: StepOutcome[];
  /** El evento del ÚLTIMO paso que generó análisis: la conclusión del escenario. */
  final?: EventRecord;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let runCounter = 0;

export function nextCounter(): number {
  return ++runCounter;
}

export async function runScenario(app: App, scenario: Scenario, counter = nextCounter()): Promise<ScenarioRun> {
  const port = (app.server.address() as { port: number }).port;
  const ip = scenario.ip(counter);
  const base: Headers = { ...scenario.headers, 'x-lab-client-ip': ip, 'x-lab-scenario': scenario.id };
  const out: StepOutcome[] = [];
  let lastBody = '';
  const hostHeader = `127.0.0.1:${port}`;

  const doReq = async (label: string, method: string, path: string, extra: Headers = {}, body?: string) => {
    const r = await httpRequest(port, method, path, { ...base, ...extra }, body);
    const seq = Number(r.headers['x-vigia-event']);
    const event = app.events.list().find((e) => e.seq === seq);
    out.push({ label, method, path, status: r.status, ...(event ? { event } : {}) });
    return r;
  };

  for (const step of scenario.steps) {
    const times = step.repeat ?? 1;
    let signedHeaders: Headers | undefined;
    for (let i = 1; i <= times; i++) {
      let path = (step.path ?? '/').replace('{i}', String(i));
      if (step.followCanary) {
        const m = new RegExp(`/__vigia/c/${step.followCanary}/[a-f0-9]+\\.[a-f0-9]+`).exec(lastBody);
        path = m?.[0] ?? '/__vigia/c/missing';
      }
      const extra: Headers = { ...(step.headers ?? {}) };
      if (step.sign && app.lab) {
        const nowSec = Math.floor(app.deps.now() / 1000);
        const host = step.sign === 'tampered' ? 'otro-sitio.test' : hostHeader;
        // 'replay' firma UNA vez y reenvía exactamente lo mismo; 'valid' y 'tampered' firman cada vez con nonce nuevo.
        if (step.sign !== 'replay' || !signedHeaders) {
          signedHeaders = signRequest(app.lab.bot, { host, method: step.method ?? 'GET', path, created: nowSec - 1, expires: nowSec + 120 });
        }
        Object.assign(extra, signedHeaders);
      }
      const r = await doReq(times > 1 ? `${step.label} (${i}/${times})` : step.label, step.method ?? 'GET', path, extra);
      lastBody = r.body;

      if (step.assets) {
        await doReq('CSS', 'GET', '/assets/site.css', { accept: 'text/css,*/*;q=0.1' });
        await doReq('JS', 'GET', '/assets/site.js', { accept: '*/*' });
      }
      if (step.beacon) {
        await doReq('baliza de JavaScript', 'POST', '/__vigia/beacon', { 'content-type': 'text/plain' }, JSON.stringify({ ...step.beacon, plugins: 3, hardwareConcurrency: 8 }));
      }
      if (step.gapMs) await sleep(step.gapMs);
    }
  }

  // La conclusión es el último evento "de página" (no el de un recurso suelto ni el de la baliza).
  const pageEvents = out.filter((o) => o.event && !['CSS', 'JS', 'baliza de JavaScript'].includes(o.label)).map((o) => o.event!);
  const final = pageEvents[pageEvents.length - 1];
  return { scenarioId: scenario.id, ip, steps: out, ...(final ? { final } : {}) };
}

/** Petición libre para el formulario "Pruébalo tú". */
export async function runProbe(
  app: App,
  p: { path: string; ip: string; headers: Headers; sign?: 'valid' | 'tampered' },
): Promise<StepOutcome> {
  const port = (app.server.address() as { port: number }).port;
  const headers: Headers = { ...p.headers, 'x-lab-client-ip': p.ip, 'x-lab-scenario': 'probe' };
  if (p.sign && app.lab) {
    const nowSec = Math.floor(app.deps.now() / 1000);
    Object.assign(headers, signRequest(app.lab.bot, {
      host: p.sign === 'tampered' ? 'otro-sitio.test' : `127.0.0.1:${port}`, method: 'GET', path: p.path, created: nowSec - 1, expires: nowSec + 120,
    }));
  }
  const r = await httpRequest(port, 'GET', p.path, headers);
  const seq = Number(r.headers['x-vigia-event']);
  const event = app.events.list().find((e) => e.seq === seq);
  return { label: 'Petición personalizada', method: 'GET', path: p.path, status: r.status, ...(event ? { event } : {}) };
}

export type { Assessment };
