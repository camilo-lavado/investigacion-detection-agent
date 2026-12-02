/**
 * TIPOS DEL DOMINIO
 * =================
 * Leer este archivo primero: define el "vocabulario" del proyecto.
 *
 * Idea central (ver docs/decisiones/ADR-002): NO existe una prueba única que diga
 * "esto es un agente de IA". Lo que hacemos es juntar EVIDENCIA de varias capas
 * (cada capa es una `Signal`) y combinarla en dos conclusiones separadas:
 *
 *   1. IDENTIDAD  -> ¿quién DICE ser, y qué tan bien lo podemos comprobar?
 *   2. PUNTAJE    -> ¿qué tan "automatizado" parece el visitante? (0-100)
 *
 * Separarlas evita el error más común: confiar en el User-Agent (que cualquiera puede escribir).
 */

/** Cabeceras HTTP con nombres en minúscula (así las entrega Node). */
export type Headers = Record<string, string>;

/** Todo lo que sabemos de UNA petición, ya normalizado. Las señales solo leen esto. */
export interface RequestFacts {
  method: string;
  /** Ruta sin query string, p. ej. "/llms.txt". */
  path: string;
  query: string;
  /** Equivale a `@authority` en HTTP Message Signatures (RFC 9421). */
  host: string;
  headers: Headers;
  /** IP "real" del cliente, ya resuelta por net/clientIp.ts (nunca confiar a ciegas en X-Forwarded-For). */
  ip: string;
  /** Epoch en milisegundos. */
  ts: number;
}

/** Para qué existe un bot. Importa porque cambia qué hará el dueño del sitio con él. */
export type BotCategory =
  | 'training' //       recolecta contenido para entrenar modelos
  | 'search' //         indexa para respuestas de buscadores con IA
  | 'user-fetch' //     descarga una página porque una persona se lo pidió en un chat
  | 'agent-browser' //  navegador real controlado por un agente
  | 'coding-agent' //   agente de programación (leen llms.txt como herramienta)
  | 'http-library'; //  librería/cliente HTTP genérico (curl, python-requests…) — no es una "identidad de IA"

/** Cómo podemos comprobar que alguien que dice ser X realmente lo es. */
export type Verification =
  | { kind: 'ip-ranges'; key: string } //  el operador publica rangos de IP (JSON)
  | { kind: 'rdns'; suffixes: string[] } // DNS inverso + confirmación directa (FCrDNS), estilo Googlebot
  | { kind: 'none' }; //                     solo existe el User-Agent: se puede bloquear/permitir, no verificar

export interface BotProfile {
  id: string;
  operator: string;
  /** Subcadena (sin distinguir mayúsculas) que identifica al bot en el User-Agent. */
  token: string;
  category: BotCategory;
  verification: Verification;
  /** Dónde está documentado (para estudiar y para citar). */
  docs: string;
  note?: string;
}

/**
 * Resultado de UNA señal. Está diseñado para ser EXPLICABLE: cada señal dice qué vio (`evidence`),
 * por qué importa (`why`) y cómo se evade (`limits`). La interfaz del laboratorio muestra estos tres campos.
 */
export interface SignalResult {
  id: string;
  title: string;
  fired: boolean;
  /** Contribución al puntaje de automatización. Positivo = más automatizado; negativo = más humano. */
  weight: number;
  evidence: string;
  why: string;
  limits: string;
  /** Datos estructurados opcionales (p. ej. qué superficie del honeypot se activó). */
  data?: Record<string, unknown>;
  /** Si la señal aporta o cambia la identidad del visitante. */
  identity?: Identity;
}

/**
 * Qué tan comprobada está la identidad. Orden de confianza (de mayor a menor):
 *   cryptographic > network > claimed ; `spoofed` = dijo ser X pero la comprobación FALLÓ.
 */
export type IdentityLevel = 'cryptographic' | 'network' | 'claimed' | 'spoofed' | 'none';

export interface Identity {
  level: IdentityLevel;
  bot?: BotProfile;
  /** Texto legible: "GPTBot (OpenAI)" o el origen de la firma. */
  label?: string;
  detail: string;
}

export type Verdict =
  | 'verified-agent' //     identidad comprobada (criptografía o red)
  | 'spoofed-agent' //      dice ser un bot conocido pero NO coincide (suplantación)
  | 'unverified-agent' //   dice ser un bot conocido y no hay forma de comprobarlo
  | 'likely-automated' //   sin identidad, pero el comportamiento/huellas apuntan a automatización
  | 'suspicious' //         indicios parciales
  | 'likely-human'; //      sin indicios (¡no es lo mismo que "seguro humano"!)

export type Severity = 'none' | 'info' | 'warn' | 'high';

export interface Assessment {
  id: string;
  at: number;
  request: { method: string; path: string; host: string; ip: string; userAgent: string };
  signals: SignalResult[];
  identity: Identity;
  /** 0-100. Alto = más probable que sea software y no una persona. */
  score: number;
  verdict: Verdict;
  severity: Severity;
}
