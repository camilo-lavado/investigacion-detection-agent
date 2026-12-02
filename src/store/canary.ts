/**
 * CANARIOS (HONEYPOTS CON URL ÚNICA)
 * ==================================
 * QUÉ: URLs "trampa" que ningún visitante normal pide. Si alguien las pide, sabemos algo muy preciso.
 * POR QUÉ: responden la pregunta del profesor de forma directa:
 *   - Canario "llms": se lista DENTRO de /llms.txt. Si alguien lo visita, no solo pidió el archivo:
 *     LO LEYÓ Y SIGUIÓ SUS ENLACES. Es la prueba de que un agente consumió el contenido.
 *   - Canario "hidden": enlace invisible en el HTML + `Disallow` en robots.txt. Un humano no lo ve; un bot
 *     educado no lo sigue (por robots.txt). Quien lo visita ignora robots.txt o lee el HTML sin renderizar.
 *
 * DISEÑO DE LA URL:  /__vigia/c/<superficie>/<nonce>.<mac>
 *   - nonce: aleatorio, distinto en CADA entrega => sabemos a QUIÉN se le entregó (IP/UA/hora).
 *     Si luego otra IP pide el canario, vemos que el contenido se "retransmitió" (p. ej. un agente que lo pasa a otra infraestructura).
 *   - mac:   HMAC-SHA256(secreto, superficie + nonce). Sin el secreto nadie puede FABRICAR canarios válidos,
 *     así que un visitante que "adivina" la ruta no genera falsas alarmas ni puede inundarnos con ellas.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type CanarySurface = 'llms' | 'hidden';

export interface IssuedTo {
  ip: string;
  userAgent: string;
  at: number;
  path: string;
}

export interface CanaryCheck {
  valid: boolean;
  surface?: CanarySurface;
  nonce?: string;
  issuedTo?: IssuedTo;
}

const PATH_RE = /^\/__vigia\/c\/(llms|hidden)\/([a-f0-9]{16})\.([a-f0-9]{16})$/;

export class CanaryService {
  private issued = new Map<string, IssuedTo>();
  private secret: string;
  private max: number;

  constructor(secret: string, max = 2_000) {
    this.secret = secret;
    this.max = max;
  }

  private mac(surface: CanarySurface, nonce: string): string {
    return createHmac('sha256', this.secret).update(`${surface}.${nonce}`).digest('hex').slice(0, 16);
  }

  /** Crea un canario nuevo y recuerda a quién se lo entregamos. Devuelve la RUTA (no la URL completa). */
  issue(surface: CanarySurface, to: IssuedTo): string {
    const nonce = randomBytes(8).toString('hex');
    this.issued.set(nonce, to);
    if (this.issued.size > this.max) {
      const oldest = this.issued.keys().next().value;
      if (oldest !== undefined) this.issued.delete(oldest);
    }
    return `/__vigia/c/${surface}/${nonce}.${this.mac(surface, nonce)}`;
  }

  check(path: string): CanaryCheck {
    const m = PATH_RE.exec(path);
    if (!m) return { valid: false };
    const [, surface, nonce, mac] = m as unknown as [string, CanarySurface, string, string];
    const expected = Buffer.from(this.mac(surface, nonce));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { valid: false };
    return { valid: true, surface, nonce, issuedTo: this.issued.get(nonce) };
  }
}
