/**
 * ESCENARIOS DEL LABORATORIO
 * ==========================
 * Cada escenario es una HISTORIA: "un visitante así se comporta así" + lo que EXPECTAMOS que concluya Vigía.
 * Se ejecutan como peticiones HTTP reales contra el servidor (no son atajos): pasan por toda la tubería.
 * Sirven para tres cosas a la vez:
 *   1. aprender (cada uno tiene `teaches`),
 *   2. pruebas automáticas (test/scenarios.test.ts exige que el veredicto sea el esperado),
 *   3. la matriz de evasión del panel (qué señal atrapa a quién, y a quién NO atrapa nadie).
 *
 * Las IP son de documentación (RFC 5737) o de rango privado/CGNAT; coinciden con los rangos FIXTURE
 * de src/net/ipRanges.ts (labFixtureRanges). El número {n} rota para que cada ejecución sea un "cliente nuevo".
 */
import type { Headers, Verdict } from '../types.ts';

export type SignMode = 'valid' | 'tampered' | 'replay';

export interface Step {
  label: string;
  path?: string;
  method?: string;
  headers?: Headers;
  /** Repetir el paso N veces. */
  repeat?: number;
  /** `{i}` en `path` se reemplaza por el número de repetición. */
  gapMs?: number;
  /** Seguir un canario que apareció en la respuesta anterior (llms.txt u HTML). */
  followCanary?: 'llms' | 'hidden';
  sign?: SignMode;
  /** Pedir CSS y JS de la página, como haría un navegador real. */
  assets?: boolean;
  /** Enviar la baliza de JavaScript con estos valores. */
  beacon?: { webdriver: boolean; languages: number; chromeObject: boolean };
}

export interface Scenario {
  id: string;
  title: string;
  story: string;
  teaches: string;
  ip: (n: number) => string;
  headers: Headers;
  steps: Step[];
  expect: Verdict;
  /** Señales que DEBEN haberse activado en el último paso con evidencia (para pruebas y matriz). */
  mustFire?: string[];
  /** Si el escenario muestra un LÍMITE del enfoque, se explica aquí. */
  limitation?: string;
}

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CHROME_HEADERS: Headers = {
  'user-agent': CHROME_UA,
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'es-CL,es;q=0.9,en;q=0.8',
  'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
  'sec-fetch-dest': 'document',
};
const WITH_USER = { ...CHROME_HEADERS, 'sec-fetch-user': '?1' };

const ip = (prefix: string, min = 10, max = 250) => (n: number) => `${prefix}${min + (n % (max - min))}`;

const GPTBOT_UA = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot';

export const SCENARIOS: Scenario[] = [
  {
    id: 'human-chrome',
    title: 'Persona con Chrome',
    story: 'Alguien abre la portada, el navegador baja CSS y JS, el script reporta que no hay automatización.',
    teaches: 'El caso base: la mayoría de las visitas NO deben generar alertas. Evidencia a favor de una persona: recursos cargados, JS ejecutado, cabeceras de navegación.',
    ip: ip('198.18.0.'), headers: WITH_USER, expect: 'likely-human',
    steps: [{ label: 'Abre la portada', path: '/', assets: true, beacon: { webdriver: false, languages: 3, chromeObject: true } }],
  },
  {
    id: 'seo-person-llms',
    title: 'Persona curiosa abre /llms.txt',
    story: 'Una persona (p. ej. alguien de SEO) pega /llms.txt en su navegador para ver qué contiene.',
    teaches: 'Pedir llms.txt NO basta para alertar: también lo piden humanos. Por eso "machine-resource" pesa poco y la alerta exige más evidencia. (Ahrefs 2026: el 4% de las peticiones a llms.txt son de humanos.)',
    ip: ip('198.18.1.'), headers: WITH_USER, expect: 'likely-human',
    steps: [{ label: 'Abre /llms.txt', path: '/llms.txt' }],
  },
  {
    id: 'gptbot-verified',
    title: 'GPTBot verdadero lee robots.txt y llms.txt',
    story: 'El rastreador de entrenamiento de OpenAI llega desde un rango de IP publicado por OpenAI (aquí: FIXTURE de laboratorio).',
    teaches: 'Verificación de red: User-Agent + IP coinciden => identidad creíble. Severidad "aviso" porque es un bot de ENTRENAMIENTO. El dueño decide qué hacer (permitir/bloquear en robots.txt).',
    ip: ip('203.0.113.'), headers: { 'user-agent': GPTBOT_UA, accept: '*/*' }, expect: 'verified-agent',
    mustFire: ['ua-declared', 'ip-verification'],
    steps: [
      { label: 'Pide /robots.txt', path: '/robots.txt' },
      { label: 'Pide /llms.txt', path: '/llms.txt' },
    ],
  },
  {
    id: 'chatgpt-user-verified',
    title: 'ChatGPT-User (a pedido de una persona)',
    story: 'Una persona le pide a ChatGPT "resume esta página"; el agente descarga la URL en su nombre.',
    teaches: 'Mismo mecanismo, distinta categoría: "user-fetch" => severidad solo informativa. No es lo mismo un agente que entrena que uno que lee por encargo de un humano.',
    ip: ip('203.0.113.'), headers: { 'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot', accept: '*/*' },
    expect: 'verified-agent', mustFire: ['ip-verification'],
    steps: [{ label: 'Descarga la portada', path: '/' }],
  },
  {
    id: 'claudebot-verified',
    title: 'ClaudeBot verdadero',
    story: 'El rastreador de Anthropic llega desde un rango publicado por Anthropic (aquí: FIXTURE).',
    teaches: 'Cada operador publica sus rangos por separado; el registro los guarda por clave (`anthropic`, `openai-gptbot`…).',
    ip: ip('198.51.100.', 1, 120), headers: { 'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)', accept: '*/*' },
    expect: 'verified-agent', mustFire: ['ip-verification'],
    steps: [{ label: 'Pide /llms.txt', path: '/llms.txt' }],
  },
  {
    id: 'claude-agent-browser',
    title: 'Navegador de agente con token Claude-Agent',
    story: 'Un navegador REAL (Chrome) alojado por el operador, que añade el token `Claude-Agent` a su User-Agent.',
    teaches: 'Un agente puede ser un navegador completo: ejecuta JS y carga recursos. Lo que lo delata honestamente es el token en el User-Agent + su IP publicada. Sin eso sería casi indistinguible de una persona.',
    ip: ip('198.51.100.', 130, 250),
    headers: { ...CHROME_HEADERS, 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0) Chrome/131.0.0.0 Safari/537.36' },
    expect: 'verified-agent', mustFire: ['ip-verification'],
    steps: [{ label: 'Navega la portada', path: '/', assets: true, beacon: { webdriver: false, languages: 1, chromeObject: true } }],
  },
  {
    id: 'gptbot-spoofed',
    title: 'Suplantación: dice ser GPTBot pero viene de otra IP',
    story: 'Alguien copió el User-Agent de GPTBot (para colarse en una lista de permitidos) pero sale desde una IP cualquiera.',
    teaches: 'Por qué NO se confía en el User-Agent: es texto libre. La verificación de red convierte el "dice ser" en "MIENTE". Severidad ALTA.',
    ip: (n) => `100.64.${(n % 200) + 10}.7`, headers: { 'user-agent': GPTBOT_UA, accept: '*/*' }, expect: 'spoofed-agent',
    mustFire: ['ip-verification'],
    steps: [{ label: 'Pide /llms.txt', path: '/llms.txt' }],
  },
  {
    id: 'ccbot-unverifiable',
    title: 'CCBot: se identifica, pero no hay cómo comprobarlo',
    story: 'Common Crawl se presenta con su User-Agent, pero no publica una lista de IPs que podamos usar aquí.',
    teaches: '"No verificable" es un resultado HONESTO, distinto de "verificado". Puedes permitirlo o bloquearlo por nombre, sabiendo que cualquiera podría imitarlo.',
    ip: ip('100.64.50.'), headers: { 'user-agent': 'CCBot/2.0 (https://commoncrawl.org/faq/)', accept: '*/*' }, expect: 'unverified-agent',
    steps: [{ label: 'Pide /llms.txt', path: '/llms.txt' }],
  },
  {
    id: 'curl-llms',
    title: 'curl pidiendo llms.txt',
    story: 'Un desarrollador (o un script) descarga /llms.txt con curl.',
    teaches: 'Una librería HTTP + un recurso para máquinas ya suma lo suficiente para considerarlo automatizado. Ojo: puede ser un humano probando; la severidad es "aviso", no "alto".',
    ip: ip('100.64.60.'), headers: { 'user-agent': 'curl/8.5.0', accept: '*/*' }, expect: 'likely-automated',
    mustFire: ['ua-declared', 'machine-resource'],
    steps: [{ label: 'curl /llms.txt', path: '/llms.txt' }],
  },
  {
    id: 'python-burst',
    title: 'Script de Python que recorre el sitio',
    story: 'python-requests pide 40 páginas seguidas, sin cargar recursos ni ejecutar JavaScript.',
    teaches: 'Comportamiento: ritmo alto + solo HTML + sin JS. Aquí se ve por qué hace falta MEMORIA (la ventana deslizante): ninguna petición suelta es sospechosa.',
    ip: ip('100.64.70.'), headers: { 'user-agent': 'python-requests/2.32.3', accept: '*/*' }, expect: 'likely-automated',
    mustFire: ['behavior', 'client-js'],
    steps: [{ label: '40 páginas en ráfaga', path: '/docs/pagina-{i}', repeat: 40, gapMs: 0 }],
  },
  {
    id: 'headless-default',
    title: 'Chrome headless sin disimular',
    story: 'Un scraper con Playwright/Puppeteer en configuración por defecto: UA "HeadlessChrome" y navigator.webdriver = true.',
    teaches: 'Las señales de navegador atrapan lo básico. La baliza de JS reporta que el navegador se declara automatizado.',
    ip: ip('100.64.80.'), headers: { ...CHROME_HEADERS, 'user-agent': CHROME_UA.replace('Chrome/', 'HeadlessChrome/') }, expect: 'likely-automated',
    mustFire: ['header-consistency', 'client-js'],
    steps: [
      { label: 'Abre la portada', path: '/', assets: true, beacon: { webdriver: true, languages: 1, chromeObject: false } },
      { label: 'Abre otra página', path: '/docs/introduccion' },
    ],
  },
  {
    id: 'stealth-scraper',
    title: 'Scraper sigiloso (copia cabeceras de Chrome)',
    story: 'Un scraper HTTP que imita las cabeceras de un Chrome real, pero solo pide HTML (no baja recursos ni ejecuta JS).',
    teaches: 'Copiar cabeceras vence a "header-consistency", pero NO la memoria de comportamiento: lo atrapa lo que NO hace (recursos, JS). Queda como "sospechoso": evidencia parcial.',
    ip: ip('100.64.90.'), headers: { ...CHROME_HEADERS }, expect: 'suspicious', mustFire: ['behavior', 'client-js'],
    steps: [{ label: '6 páginas HTML sin recursos', path: '/docs/seccion-{i}', repeat: 6, gapMs: 30 }],
  },
  {
    id: 'stealth-follows-llms',
    title: 'Rastreador sin identificar que sigue los enlaces de llms.txt',
    story: 'Se hace pasar por Chrome (como el caso Perplexity 2025, documentado por Cloudflare), lee llms.txt y sigue el "índice extendido".',
    teaches: 'El honeypot responde la pregunta del profesor: no solo supimos que pidió llms.txt, sino que LO LEYÓ y siguió el enlace. Atrapa lo que ni la identidad ni las cabeceras ven.',
    ip: ip('100.64.100.'), headers: { ...CHROME_HEADERS }, expect: 'likely-automated', mustFire: ['honeypot'],
    steps: [
      { label: 'Pide /llms.txt', path: '/llms.txt' },
      { label: 'Sigue el enlace "Índice extendido"', followCanary: 'llms' },
    ],
  },
  {
    id: 'ignores-robots-hidden',
    title: 'Rastreador que ignora robots.txt y sigue un enlace oculto',
    story: 'Lee el HTML de la portada y sigue TODOS los enlaces, incluido uno invisible para personas y prohibido en robots.txt.',
    teaches: 'Canario "hidden": las personas no lo ven y los bots educados no lo siguen (robots.txt). Quien lo pide ignora las reglas => severidad ALTA.',
    ip: ip('100.64.110.'), headers: { ...CHROME_HEADERS }, expect: 'likely-automated', mustFire: ['honeypot'],
    steps: [
      { label: 'Pide la portada', path: '/' },
      { label: 'Sigue el enlace oculto', followCanary: 'hidden' },
    ],
  },
  {
    id: 'web-bot-auth-valid',
    title: 'Agente con firma criptográfica (Web Bot Auth)',
    story: 'Un agente firma sus peticiones con Ed25519; el sitio tiene su clave pública en la lista de confianza.',
    teaches: 'Identidad MATEMÁTICA: no depende de User-Agent ni de IP. Es el futuro de la verificación, pero hoy casi nadie firma (es un borrador del IETF).',
    ip: ip('100.64.120.'), headers: { 'user-agent': 'agente-demo/1.0', accept: '*/*' }, expect: 'verified-agent', mustFire: ['web-bot-auth'],
    steps: [{ label: 'Pide /llms.txt firmado', path: '/llms.txt', sign: 'valid' }],
  },
  {
    id: 'web-bot-auth-tampered',
    title: 'Firma inválida (hecha para otro sitio)',
    story: 'Alguien reutiliza una firma capturada, pero fue emitida para OTRO host (@authority distinto).',
    teaches: 'Por qué la firma DEBE cubrir @authority: así una firma robada no sirve contra ningún otro sitio. Una firma inválida es más sospechosa que ninguna firma.',
    ip: ip('100.64.130.'), headers: { 'user-agent': 'agente-demo/1.0', accept: '*/*' }, expect: 'suspicious', mustFire: ['web-bot-auth'],
    steps: [{ label: 'Pide /llms.txt con firma ajena', path: '/llms.txt', sign: 'tampered' }],
  },
  {
    id: 'web-bot-auth-replay',
    title: 'Repetición (replay) de una petición firmada',
    story: 'La misma petición firmada se envía dos veces (alguien la capturó en tránsito y la reenvió).',
    teaches: 'Anti-replay: la primera vez es válida; la segunda se rechaza por NONCE repetido. Sin esta defensa, una firma capturada serviría mientras no expire.',
    ip: ip('100.64.140.'), headers: { 'user-agent': 'agente-demo/1.0', accept: '*/*' }, expect: 'suspicious', mustFire: ['web-bot-auth'],
    steps: [{ label: 'Envía la misma petición firmada 2 veces', path: '/llms.txt', sign: 'replay', repeat: 2 }],
  },
  {
    id: 'http-client-impersonating-browser',
    title: 'Cliente HTTP que copia las cabeceras de un navegador (estilo Scrapling «Fetcher»)',
    story: 'Un cliente HTTP ligero, sin navegador, que reproduce cabeceras de Chrome (incluidas las de «navegación iniciada por una persona») y la huella TLS de un navegador. Pide 5 páginas HTML sin bajar recursos.',
    teaches: 'Compara con «Scraper sigiloso»: aquí también se copia sec-fetch-user, y esa cabecera RESTA puntos. Una evidencia «a favor de una persona» que cuesta una línea de código forjar es una debilidad del diseño: por eso su descuento está acotado (ADR-008), pero aquí aún no alcanza para marcarlo.',
    ip: ip('100.64.150.'), headers: { ...WITH_USER }, expect: 'likely-human', mustFire: ['behavior'],
    limitation: 'Dos límites a la vez: (1) la huella TLS (JA3/JA4) no se ve desde esta capa de aplicación; hace falta observarla en el proxy; (2) las señales «a favor de una persona» son forjables y no deberían compensar señales de comportamiento. Mitigación parcial (ADR-008): el descuento humano está limitado al 40 % de la evidencia en contra; con 5 páginas sigue sin bastar, y detectar esto exigiría la capa TLS o un umbral por volumen.',
    steps: [{ label: '5 páginas HTML sin recursos', path: '/docs/seccion-{i}', repeat: 5, gapMs: 120 }],
  },
  {
    id: 'stealth-browser-crawl',
    title: 'Navegador «sigiloso» que recorre muchas páginas (estilo Camoufox)',
    story: 'Un navegador real con la automatización oculta (webdriver en false): carga CSS y JS, ejecuta la baliza y recorre 40 páginas seguidas con una cadencia casi constante.',
    teaches: 'Ocultar las marcas de automatización vence a la baliza de JS y a las cabeceras, pero no al VOLUMEN: ninguna persona abre 40 páginas en segundos. El comportamiento a lo largo de una ventana de tiempo es difícil de disimular sin volverse lento (y por tanto menos útil para el scraper).',
    ip: ip('100.64.160.'), headers: { ...WITH_USER }, expect: 'suspicious', mustFire: ['behavior'],
    steps: [{ label: '40 páginas con recursos y baliza', path: '/docs/pagina-{i}', repeat: 40, assets: true, beacon: { webdriver: false, languages: 2, chromeObject: true }, gapMs: 40 }],
  },
  {
    id: 'real-browser-agent',
    title: '⚠ Agente con navegador real que se porta como persona',
    story: 'Un agente maneja un Chrome real: carga recursos, ejecuta JS (webdriver oculto), espera tiempos irregulares y no se identifica.',
    teaches: 'EL LÍMITE HONESTO. Ninguna capa lo distingue de una persona. Es un falso negativo inevitable: por eso la defensa real es combinar identidad voluntaria (firmas) + reglas legales/robots, no "cazar" a todos.',
    ip: ip('198.18.2.'), headers: { ...WITH_USER }, expect: 'likely-human',
    limitation: 'Indistinguible de una persona con las señales de este proyecto. Detectarlo exigiría análisis de movimiento del mouse/teclado (p. ej. servicios comerciales) con sus propios costos de privacidad y falsos positivos.',
    steps: [
      { label: 'Portada + recursos + JS', path: '/', assets: true, beacon: { webdriver: false, languages: 2, chromeObject: true }, gapMs: 90 },
      { label: 'Segunda página', path: '/docs/introduccion', assets: true, gapMs: 140 },
      { label: 'Tercera página', path: '/docs/deteccion', assets: true },
    ],
  },
];
