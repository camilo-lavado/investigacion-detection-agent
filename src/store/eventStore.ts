/**
 * BITÁCORA DE EVENTOS
 * ===================
 * Guarda las últimas N evaluaciones (buffer circular en RAM) y permite "suscribirse" para recibirlas en vivo
 * (el panel del laboratorio usa Server-Sent Events sobre esto). Opcionalmente también las escribe a un archivo JSONL.
 */
import { appendFileSync } from 'node:fs';
import type { Assessment } from '../types.ts';
import type { AlertOutcome } from '../alerts/alerter.ts';

export interface EventRecord {
  seq: number;
  assessment: Assessment;
  alert: AlertOutcome;
  /** Qué hizo el sistema con esta petición (mitigaciones aplicadas). */
  actions: string[];
  /** Solo en laboratorio: qué escenario simulado la originó. */
  scenario?: string;
}

type Listener = (e: EventRecord) => void;

export class EventStore {
  private events: EventRecord[] = [];
  private listeners = new Set<Listener>();
  private seq = 0;
  private max: number;
  private file: string | undefined;

  constructor(max = 500, file?: string) {
    this.max = max;
    this.file = file;
  }

  push(e: Omit<EventRecord, 'seq'>): EventRecord {
    const rec = { ...e, seq: ++this.seq };
    this.events.push(rec);
    if (this.events.length > this.max) this.events.shift();
    if (this.file) appendFileSync(this.file, `${JSON.stringify(rec)}\n`);
    for (const l of this.listeners) l(rec);
    return rec;
  }

  list(): EventRecord[] {
    return [...this.events];
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  clear(): void {
    this.events = [];
  }
}
