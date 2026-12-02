/** Utilidades compartidas por las pruebas. */
import type { App } from '../src/app.ts';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import type { Deps } from '../src/engine/context.ts';
import type { AlertSink } from '../src/alerts/alerter.ts';

/** Arranca una app real en un puerto libre. Hay que llamar `stop()` al final. */
export async function startApp(
  env: Record<string, string> = { LAB_MODE: '1' },
  overrides: Partial<Deps> = {},
  sinks?: AlertSink[],
): Promise<{ app: App; port: number; stop: () => Promise<void>; config: Config }> {
  const config = loadConfig({ CANARY_SECRET: 'secreto-de-prueba', ...env });
  const app = createApp(config, overrides, sinks ?? []); // sin ConsoleSink: el runner de pruebas usa stdout
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  const port = (app.server.address() as { port: number }).port;
  return { app, port, config, stop: () => new Promise((r) => { app.server.close(() => r()); app.server.closeAllConnections(); }) };
}
