/**
 * PRUEBAS DE ESCENARIOS (extremo a extremo)
 * Cada escenario del laboratorio se ejecuta como tráfico HTTP real y se exige que Vigía llegue a la conclusión
 * esperada. Es la "especificación ejecutable" del proyecto: si cambias un peso o un umbral y algo se rompe,
 * aquí verás exactamente qué historia dejó de funcionar.
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS } from '../src/lab/scenarios.ts';
import { runScenario } from '../src/lab/simulator.ts';
import { startApp } from './helpers.ts';

let ctx: Awaited<ReturnType<typeof startApp>>;
before(async () => { ctx = await startApp({ LAB_MODE: '1' }); });
after(async () => { await ctx.stop(); });

for (const s of SCENARIOS) {
  test(`escenario «${s.id}» => ${s.expect}`, async () => {
    const run = await runScenario(ctx.app, s);
    const a = run.final?.assessment;
    assert.ok(a, 'el escenario debe producir una evaluación');
    assert.equal(a.verdict, s.expect, `veredicto (puntaje ${a.score}): ${a.signals.filter((x) => x.fired).map((x) => `${x.id}:${x.weight}`).join(', ')}`);
    for (const id of s.mustFire ?? []) {
      assert.ok(a.signals.find((x) => x.id === id)?.fired, `la señal ${id} debía activarse`);
    }
  });
}

test('un bot de ENTRENAMIENTO verificado genera alerta de aviso; uno pedido por una persona solo información', async () => {
  const get = async (id: string) => (await runScenario(ctx.app, SCENARIOS.find((s) => s.id === id)!)).final!.assessment;
  assert.equal((await get('gptbot-verified')).severity, 'warn');
  assert.equal((await get('chatgpt-user-verified')).severity, 'info');
  assert.equal((await get('gptbot-spoofed')).severity, 'high');
  assert.equal((await get('ignores-robots-hidden')).severity, 'high');
  assert.equal((await get('human-chrome')).severity, 'none');
});
