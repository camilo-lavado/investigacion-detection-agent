/**
 * CONTEXTO DE EJECUCIÓN
 * =====================
 * `Deps` agrupa todo lo que el motor necesita del "mundo exterior" (reloj, DNS, claves, memorias…).
 * Se INYECTA en vez de importarse directamente => en las pruebas pasamos versiones falsas
 * (reloj fijo, DNS simulado) y los tests son rápidos y deterministas. Esto es "inyección de dependencias"
 * sin ningún framework: solo un objeto.
 */
import type { Config } from '../config.ts';
import type { BotProfile, RequestFacts, SignalResult } from '../types.ts';
import type { IpRangeRegistry } from '../net/ipRanges.ts';
import type { DnsResolver } from '../net/dns.ts';
import type { KeyResolver, NonceCache } from '../crypto/webBotAuth.ts';
import type { BehaviorStore, BeaconStore } from '../store/behaviorStore.ts';
import type { CanaryService } from '../store/canary.ts';

export interface Deps {
  config: Config;
  now: () => number;
  ipRanges: IpRangeRegistry;
  dns: DnsResolver;
  keys: KeyResolver;
  nonces: NonceCache;
  behavior: BehaviorStore;
  beacons: BeaconStore;
  canaries: CanaryService;
}

export interface SignalContext {
  facts: RequestFacts;
  deps: Deps;
  userAgent: string;
  /** Bot del catálogo que el User-Agent DICE ser (aún sin verificar). */
  claimed: BotProfile | undefined;
}

/** Una señal = una función que mira la petición y devuelve evidencia explicable. */
export type Signal = (ctx: SignalContext) => SignalResult | Promise<SignalResult>;
