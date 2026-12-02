/** Pruebas del motor y de las piezas con estado: señales, canarios, comportamiento y alertas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, combineScore, verdictFor } from '../src/engine/analyze.ts';
import { Alerter, MemorySink } from '../src/alerts/alerter.ts';
import { CanaryService } from '../src/store/canary.ts';
import { BehaviorStore, kindOf } from '../src/store/behaviorStore.ts';
import { matchBot } from '../src/catalog/bots.ts';
import { loadConfig } from '../src/config.ts';
import { labFixtureRanges, IpRangeRegistry } from '../src/net/ipRanges.ts';
import { createApp } from '../src/app.ts';
import type { Assessment, RequestFacts } from '../src/types.ts';

const facts = (over: Partial<RequestFacts> = {}): RequestFacts => ({
  method: 'GET', path: '/llms.txt', query: '', host: 'sitio.test', ip: '203.0.113.10', ts: 1_700_000_000_000,
  headers: { 'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot' },
  ...over,
});

function depsWith(env: Record<string, string>, ranges?: IpRangeRegistry) {
  const app = createApp(loadConfig({ CANARY_SECRET: 's', ...env }), ranges ? { ipRanges: ranges } : {}, []);
  return app.deps;
}

// ---- Catálogo --------------------------------------------------------------------------------------
test('el catálogo distingue bots parecidos (ClaudeBot ≠ Claude-User ≠ Claude-SearchBot)', () => {
  assert.equal(matchBot('xx ClaudeBot/1.0')?.id, 'claudebot');
  assert.equal(matchBot('xx Claude-User/1.0')?.id, 'claude-user');
  assert.equal(matchBot('xx Claude-SearchBot/1.0')?.id, 'claude-searchbot');
  assert.equal(matchBot('Mozilla/5.0 Chrome/131'), undefined);
});

// ---- Falla hacia la desconfianza -------------------------------------------------------------------
test('SIN rangos cargados un "GPTBot" NO queda verificado: queda "declarado, no verificable"', async () => {
  const a = await analyze(facts(), depsWith({}, new IpRangeRegistry())); // sin LAB_MODE ni rangos
  assert.equal(a.verdict, 'unverified-agent');
  assert.notEqual(a.identity.level, 'network');
});

test('con rangos y la IP correcta queda verificado; con otra IP, suplantado', async () => {
  const d = depsWith({}, labFixtureRanges());
  assert.equal((await analyze(facts(), d)).verdict, 'verified-agent');
  assert.equal((await analyze(facts({ ip: '100.64.1.1' }), d)).verdict, 'spoofed-agent');
});

test('en producción la IP se guarda enmascarada; en laboratorio, completa', async () => {
  const prod = await analyze(facts(), depsWith({}, labFixtureRanges()));
  assert.equal(prod.request.ip, '203.0.113.0');
  const lab = await analyze(facts(), depsWith({ LAB_MODE: '1' }));
  assert.equal(lab.request.ip, '203.0.113.10');
});

test('verdictFor: umbrales de puntaje', () => {
  const none = { level: 'none' as const, detail: '' };
  assert.equal(verdictFor(none, 10), 'likely-human');
  assert.equal(verdictFor(none, 30), 'suspicious');
  assert.equal(verdictFor(none, 60), 'likely-automated');
});

// ---- Canarios ---------------------------------------------------------------------------------------
test('canario: una ruta emitida valida; una fabricada o alterada, no', () => {
  const c = new CanaryService('secreto');
  const path = c.issue('llms', { ip: '1.1.1.1', userAgent: 'x', at: 0, path: '/llms.txt' });
  assert.equal(c.check(path).valid, true);
  assert.equal(c.check(path.replace(/.$/, (ch) => (ch === 'a' ? 'b' : 'a'))).valid, false);
  assert.equal(c.check('/__vigia/c/llms/0123456789abcdef.0123456789abcdef').valid, false);
  assert.equal(new CanaryService('otro-secreto').check(path).valid, false);
});

test('canario: recuerda a quién se entregó (para detectar retransmisión)', () => {
  const c = new CanaryService('s');
  const path = c.issue('hidden', { ip: '9.9.9.9', userAgent: 'ua', at: 5, path: '/' });
  assert.equal(c.check(path).issuedTo?.ip, '9.9.9.9');
});

// ---- Comportamiento --------------------------------------------------------------------------------
test('kindOf clasifica páginas, recursos y archivos de máquina', () => {
  assert.equal(kindOf('/'), 'html');
  assert.equal(kindOf('/docs/a'), 'html');
  assert.equal(kindOf('/assets/site.css'), 'asset');
  assert.equal(kindOf('/llms.txt'), 'other');
  assert.equal(kindOf('/__vigia/c/llms/x.y'), 'other');
});

test('BehaviorStore tiene un tope de claves (no se puede agotar la memoria con muchas IP)', () => {
  const s = new BehaviorStore({ maxKeys: 3 });
  for (let i = 0; i < 10; i++) s.record({ ip: `10.0.0.${i}`, ts: 1000, path: '/' });
  assert.equal(s.recent('10.0.0.0', 1000).length, 0); // las más viejas se expulsaron
  assert.equal(s.recent('10.0.0.9', 1000).length, 1);
});

test('BehaviorStore olvida lo que sale de la ventana', () => {
  const s = new BehaviorStore({ windowMs: 1000 });
  s.record({ ip: '1.1.1.1', ts: 0, path: '/' });
  s.record({ ip: '1.1.1.1', ts: 5000, path: '/' });
  assert.equal(s.recent('1.1.1.1', 5000).length, 1);
});

// ---- Alertas ---------------------------------------------------------------------------------------
const assessment = (over: Partial<Assessment> = {}): Assessment => ({
  id: 'x', at: 0, request: { method: 'GET', path: '/', host: 'h', ip: '1.1.1.1', userAgent: 'ua' }, signals: [],
  identity: { level: 'none', detail: '' }, score: 80, verdict: 'likely-automated', severity: 'warn', ...over,
});

test('alertas: bajo el umbral no se envía', async () => {
  const sink = new MemorySink(); let t = 0;
  const al = new Alerter({ sinks: [sink], minSeverity: 'warn', cooldownMs: 1000, now: () => t });
  assert.equal((await al.handle(assessment({ severity: 'info' }))).status, 'below-threshold');
  assert.equal(sink.sent.length, 0);
});

test('alertas: enfriamiento evita repetir el mismo aviso y se reabre pasado el tiempo', async () => {
  const sink = new MemorySink(); let t = 0;
  const al = new Alerter({ sinks: [sink], minSeverity: 'warn', cooldownMs: 1000, now: () => t });
  assert.equal((await al.handle(assessment())).status, 'sent');
  assert.equal((await al.handle(assessment())).status, 'suppressed-cooldown');
  t = 1500;
  assert.equal((await al.handle(assessment())).status, 'sent');
  assert.equal(sink.sent.length, 2);
});

test('alertas: si la severidad SUBE, se avisa aunque haya enfriamiento', async () => {
  const sink = new MemorySink();
  const al = new Alerter({ sinks: [sink], minSeverity: 'warn', cooldownMs: 60_000, now: () => 0 });
  await al.handle(assessment({ severity: 'warn' }));
  assert.equal((await al.handle(assessment({ severity: 'high' }))).status, 'sent');
});

test('alertas: si un destino falla, los demás igual reciben el aviso', async () => {
  const good = new MemorySink();
  const bad = { name: 'roto', send: async () => { throw new Error('boom'); } };
  const al = new Alerter({ sinks: [bad, good], minSeverity: 'warn', cooldownMs: 1, now: () => 0 });
  const errors = console.error; console.error = () => {};
  try { await al.handle(assessment()); } finally { console.error = errors; }
  assert.equal(good.sent.length, 1);
});

// ---- Tope al descuento «a favor de una persona» (ADR-008) ---------------------------------------------
test('el descuento humano no puede cancelar evidencia fuerte de comportamiento', () => {
  // 55 puntos de comportamiento menos 30 de evidencia forjable: sin tope daría 25 (humano); con tope, 33 (sospechoso).
  assert.equal(combineScore([{ fired: true, weight: 55 }, { fired: true, weight: -15 }, { fired: true, weight: -15 }]), 33);
});

test('sin evidencia en contra, el descuento no produce puntajes negativos', () => {
  assert.equal(combineScore([{ fired: true, weight: -15 }, { fired: true, weight: -15 }]), 0);
});

test('con poca evidencia en contra, el descuento sigue ayudando a la persona (no es un castigo general)', () => {
  assert.equal(combineScore([{ fired: true, weight: 25 }, { fired: true, weight: -15 }]), 15); // curioso que abre llms.txt
  assert.equal(combineScore([{ fired: false, weight: 50 }, { fired: true, weight: 10 }]), 10); // señales apagadas no cuentan
});
