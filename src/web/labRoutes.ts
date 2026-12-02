/**
 * RUTAS DEL LABORATORIO (solo con LAB_MODE=1)
 * ===========================================
 * API pequeña que usa el panel (src/lab/ui.html):
 *   GET  /lab                  el panel
 *   GET  /lab/events           flujo en vivo (Server-Sent Events) de cada evaluación
 *   GET  /lab/api/state        escenarios, rangos cargados, eventos y alertas
 *   POST /lab/api/simulate     ejecuta un escenario     {scenarioId}
 *   POST /lab/api/probe        petición libre           {path, ip, headers, sign?}
 *   GET  /lab/api/matrix       corre TODOS los escenarios en una instancia aparte y devuelve señales × escenarios
 *   POST /lab/api/reset        limpia memorias y enfriamiento
 */
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { App } from '../app.ts';
import { createApp } from '../app.ts';
import { SIGNALS, THRESHOLDS } from '../engine/analyze.ts';
import { SCENARIOS } from '../lab/scenarios.ts';
import { runProbe, runScenario } from '../lab/simulator.ts';
import { readBody } from './server.ts';

const UI_PATH = new URL('../lab/ui.html', import.meta.url);

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

export async function handleLab(app: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;

  if (path === '/lab' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return void res.end(readFileSync(UI_PATH, 'utf8'));
  }

  if (path === '/lab/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': conectado\n\n');
    const off = app.events.subscribe((e) => res.write(`data: ${JSON.stringify(e)}\n\n`));
    req.on('close', off);
    return;
  }

  if (path === '/lab/api/state') {
    return json(res, 200, {
      scenarios: SCENARIOS.map(({ id, title, story, teaches, expect, limitation }) => ({ id, title, story, teaches, expect, limitation })),
      signals: SIGNALS.length,
      thresholds: THRESHOLDS,
      ranges: app.deps.ipRanges.list(),
      agents: app.deps.keys.agents(),
      config: { alertMinSeverity: app.deps.config.alertMinSeverity, alertCooldownMs: app.deps.config.alertCooldownMs, blockSpoofed: app.deps.config.blockSpoofed },
      events: app.events.list(),
      alerts: app.memorySink.sent.map((a) => ({ title: a.title, text: a.text, severity: a.severity })),
    });
  }

  if (path === '/lab/api/reset' && req.method === 'POST') {
    app.deps.behavior.clear();
    app.deps.beacons.clear();
    app.alerter.reset();
    app.events.clear();
    app.memorySink.sent.length = 0;
    return json(res, 200, { ok: true });
  }

  if (path === '/lab/api/simulate' && req.method === 'POST') {
    const { scenarioId } = JSON.parse((await readBody(req)) || '{}') as { scenarioId?: string };
    const scenario = SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) return json(res, 404, { error: 'escenario desconocido' });
    return json(res, 200, await runScenario(app, scenario));
  }

  if (path === '/lab/api/probe' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req, 16_384)) || '{}') as { path?: string; ip?: string; headers?: Record<string, string>; sign?: 'valid' | 'tampered' };
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(b.headers ?? {})) if (typeof v === 'string' && v) headers[k.toLowerCase()] = v;
    const opts: Parameters<typeof runProbe>[1] = { path: b.path || '/', ip: b.ip || '198.18.9.9', headers };
    if (b.sign) opts.sign = b.sign;
    return json(res, 200, await runProbe(app, opts));
  }

  if (path === '/lab/api/matrix') {
    // Instancia aparte: no ensucia el panel principal ni su memoria de comportamiento.
    const sandbox = createApp(app.deps.config, { now: app.deps.now }, []);
    await new Promise<void>((r) => sandbox.server.listen(0, '127.0.0.1', r));
    try {
      const rows = [];
      for (const s of SCENARIOS) {
        const run = await runScenario(sandbox, s);
        const a = run.final?.assessment;
        rows.push({
          id: s.id, title: s.title, expect: s.expect, limitation: s.limitation,
          verdict: a?.verdict, severity: a?.severity, score: a?.score, identity: a?.identity.level,
          signals: Object.fromEntries((a?.signals ?? []).map((x) => [x.id, { fired: x.fired, weight: x.weight }])),
        });
      }
      return json(res, 200, { rows });
    } finally {
      sandbox.server.close();
    }
  }

  json(res, 404, { error: 'ruta de laboratorio desconocida' });
}
