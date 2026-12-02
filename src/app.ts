/**
 * COMPOSICIÓN (donde se conectan todas las piezas)
 * ================================================
 * Aquí se "arma" la aplicación: se crean las memorias, el resolvedor de claves, los destinos de alerta y el servidor.
 * Todo lo que usa el motor entra por `Deps` (ver engine/context.ts), así que las pruebas pueden reemplazar cualquier pieza.
 */
import { existsSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { Alerter, ConsoleSink, JsonlFileSink, MemorySink, WebhookSink } from './alerts/alerter.ts';
import type { AlertSink } from './alerts/alerter.ts';
import type { Config } from './config.ts';
import { AllowlistKeyResolver, NonceCache, generateBotKeyPair } from './crypto/webBotAuth.ts';
import type { BotKeyPair, Ed25519Jwk } from './crypto/webBotAuth.ts';
import type { Deps } from './engine/context.ts';
import { systemDns } from './net/dns.ts';
import { IpRangeRegistry, labFixtureRanges } from './net/ipRanges.ts';
import { BeaconStore, BehaviorStore } from './store/behaviorStore.ts';
import { CanaryService } from './store/canary.ts';
import { EventStore } from './store/eventStore.ts';
import { createHttpServer } from './web/server.ts';

/** Material del "bot de prueba" que firma peticiones en el laboratorio. */
export interface LabKit {
  bot: BotKeyPair;
}

export interface App {
  deps: Deps;
  events: EventStore;
  alerter: Alerter;
  memorySink: MemorySink;
  lab: LabKit | undefined;
  server: Server;
}

export function createApp(config: Config, overrides: Partial<Deps> = {}, sinksOverride?: AlertSink[]): App {
  const now = overrides.now ?? Date.now;

  // --- Rangos de IP: archivo real si existe; fixture solo en laboratorio; si no, VACÍO (=> "no verificable").
  let ipRanges = overrides.ipRanges;
  if (!ipRanges) {
    if (config.ipRangesFile && existsSync(config.ipRangesFile)) ipRanges = IpRangeRegistry.fromFile(config.ipRangesFile);
    else ipRanges = config.labMode ? labFixtureRanges() : new IpRangeRegistry();
  }

  // --- Agentes firmantes de confianza: en laboratorio generamos uno de prueba; en producción vienen de un archivo TUYO.
  let lab: LabKit | undefined;
  let keys = overrides.keys;
  if (!keys) {
    if (config.labMode) {
      lab = { bot: generateBotKeyPair('https://agente-demo.test') };
      keys = new AllowlistKeyResolver({ [lab.bot.agent]: [lab.bot.jwk] });
    } else {
      const f = process.env.TRUSTED_AGENTS_FILE;
      const trusted = f && existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Record<string, Ed25519Jwk[]>) : {};
      keys = new AllowlistKeyResolver(trusted);
    }
  }

  const deps: Deps = {
    config,
    now,
    ipRanges,
    dns: overrides.dns ?? systemDns,
    keys,
    nonces: overrides.nonces ?? new NonceCache(),
    behavior: overrides.behavior ?? new BehaviorStore(),
    beacons: overrides.beacons ?? new BeaconStore(),
    canaries: overrides.canaries ?? new CanaryService(config.canarySecret),
  };

  const memorySink = new MemorySink();
  const sinks: AlertSink[] = sinksOverride ?? [new ConsoleSink(), memorySink];
  if (!sinksOverride) {
    if (config.alertsFile) sinks.push(new JsonlFileSink(config.alertsFile));
    if (config.alertWebhookUrl) sinks.push(new WebhookSink(config.alertWebhookUrl));
  } else sinks.push(memorySink);

  const alerter = new Alerter({ sinks, minSeverity: config.alertMinSeverity, cooldownMs: config.alertCooldownMs, now });
  const events = new EventStore(500, config.eventsFile);

  const app = { deps, events, alerter, memorySink, lab } as App;
  app.server = createHttpServer(app);
  return app;
}
