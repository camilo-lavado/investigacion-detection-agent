/**
 * SERVIDOR HTTP: LA TUBERÍA DE CADA PETICIÓN
 * ==========================================
 * Para cada petición al sitio:
 *
 *   1. toFacts      -> normalizar (IP confiable, cabeceras en minúscula…)
 *   2. analyze      -> señales -> identidad + puntaje + veredicto + severidad     (src/engine)
 *   3. decide alert -> ¿corresponde avisar al dueño? (umbral + enfriamiento)        (src/alerts)
 *   4. mitigar      -> aviso en cabeceras / bloqueo opcional de suplantaciones
 *   5. registrar    -> bitácora (y panel en vivo)
 *   6. responder    -> servir el contenido
 *
 * DECISIONES visibles aquí:
 *  - La alerta se ENTREGA sin esperar (`void deliver`): un webhook lento no debe frenar al visitante.
 *  - NO se le dice al visitante su veredicto ni su puntaje: revelar cómo se detecta ayuda a evadirlo
 *    (Cloudflare documenta lo mismo: bloquear abiertamente "avisa" al scraper y empieza una carrera armamentista).
 *    Solo se agrega un aviso genérico cuando hay un agente/automatización probable.
 *  - El análisis corre también para las páginas 404: los scrapers que "prueban rutas" son justo lo que queremos ver.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { App } from '../app.ts';
import { analyze } from '../engine/analyze.ts';
import { resolveClientIp } from '../net/clientIp.ts';
import type { Headers, RequestFacts } from '../types.ts';
import { handleLab } from './labRoutes.ts';
import { CANARY_PAGE, NOTICE, SITE_CSS, SITE_JS, renderDoc, renderHome, renderLlmsTxt, renderRobotsTxt, renderSitemap } from './site.ts';

export function readBody(req: IncomingMessage, limit = 4096): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) { reject(new Error('cuerpo demasiado grande')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function toFacts(req: IncomingMessage, app: App): RequestFacts {
  const headers: Headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(', ') : v;
  const url = new URL(req.url ?? '/', 'http://localhost');
  const { trustedProxyHops, labMode } = app.deps.config;
  return {
    method: req.method ?? 'GET',
    path: url.pathname,
    query: url.search,
    host: headers.host ?? '',
    headers,
    ip: resolveClientIp(req.socket.remoteAddress ?? '', headers, { trustedProxyHops, labMode }),
    ts: app.deps.now(),
  };
}

function send(res: ServerResponse, status: number, type: string, body: string, extra: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, ...extra });
  res.end(body);
}

export function createHttpServer(app: App): Server {
  const { deps, events, alerter } = app;
  const { config } = deps;

  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;

      // El laboratorio NO se analiza a sí mismo (sería ruido en el panel).
      if (config.labMode && path.startsWith('/lab')) return await handleLab(app, req, res);

      const facts = toFacts(req, app);
      const assessment = await analyze(facts, deps);

      // --- Mitigaciones ------------------------------------------------------------------------------
      const actions: string[] = ['registrar evento'];
      const outcome = alerter.decide(assessment);
      if (outcome.status === 'sent') {
        actions.push(`alertar al dueño → ${outcome.sinks.join(', ')}`);
        void alerter.deliver(assessment); // sin await a propósito (ver cabecera del archivo)
      } else if (outcome.status === 'suppressed-cooldown') actions.push('alerta suprimida (enfriamiento)');

      const headers: Record<string, string> = { 'content-usage': config.contentUsage, 'cache-control': 'no-store' };
      const flagged = ['verified-agent', 'unverified-agent', 'spoofed-agent', 'likely-automated'].includes(assessment.verdict);
      if (flagged) {
        headers['x-vigia-notice'] = 'Acceso automatizado detectado y registrado; el responsable del sitio recibe alertas. Ver /llms.txt';
        actions.push('adjuntar aviso genérico en cabeceras');
      }
      let blocked = false;
      if (config.blockSpoofed && assessment.verdict === 'spoofed-agent') {
        blocked = true;
        actions.push('bloquear (403)');
      }

      const scenario = config.labMode ? facts.headers['x-lab-scenario'] : undefined;
      const rec = events.push({ assessment, alert: outcome, actions, ...(scenario ? { scenario } : {}) });
      if (config.labMode) headers['x-vigia-event'] = String(rec.seq); // solo para que el simulador relacione respuesta ↔ evento

      if (blocked) return send(res, 403, 'text/plain', 'Acceso denegado: el origen no coincide con el agente que declaras.\n', headers);

      // --- Contenido ---------------------------------------------------------------------------------
      const issuedTo = { ip: facts.ip, userAgent: assessment.request.userAgent, at: facts.ts, path };
      switch (true) {
        case path === '/llms.txt':
          return send(res, 200, 'text/plain', renderLlmsTxt(deps.canaries.issue('llms', issuedTo)), headers);
        case path === '/robots.txt':
          return send(res, 200, 'text/plain', renderRobotsTxt(config.contentUsage), headers);
        case path === '/sitemap.xml':
          return send(res, 200, 'application/xml', renderSitemap(), headers);
        case path === '/assets/site.css':
          return send(res, 200, 'text/css', SITE_CSS, { ...headers, 'cache-control': 'public, max-age=300' });
        case path === '/assets/site.js':
          return send(res, 200, 'text/javascript', SITE_JS, { ...headers, 'cache-control': 'public, max-age=300' });
        case path === '/__vigia/beacon' && req.method === 'POST': {
          const b = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
          deps.beacons.set(facts.ip, {
            at: facts.ts,
            webdriver: b.webdriver === true,
            languages: Number(b.languages ?? 0) || 0,
            plugins: Number(b.plugins ?? 0) || 0,
            hardwareConcurrency: Number(b.hardwareConcurrency ?? 0) || 0,
            chromeObject: b.chromeObject === true,
          });
          res.writeHead(204, headers);
          return void res.end();
        }
        case path.startsWith('/__vigia/c/'):
          // Siempre 200 (aunque el MAC sea inválido): no le enseñamos al visitante cuál canario "funcionó".
          return send(res, 200, 'text/plain', CANARY_PAGE, headers);
        case path === '/':
          return send(res, 200, 'text/html', renderHome(deps.canaries.issue('hidden', issuedTo)), headers);
        case path.startsWith('/docs/'):
          return send(res, 200, 'text/html', renderDoc(path.slice(6), deps.canaries.issue('hidden', issuedTo)), headers);
        default:
          return send(res, 404, 'text/plain', `No encontrado. ${NOTICE}\n`, headers);
      }
    } catch (err) {
      console.error('[servidor] error:', err);
      if (!res.headersSent) send(res, 500, 'text/plain', 'Error interno\n');
      else res.end();
    }
  });
}
