/**
 * EL "SITIO PROTEGIDO" DE EJEMPLO
 * ===============================
 * Contenido mínimo para que haya algo que visitar: portada, páginas, llms.txt, robots.txt y el script de baliza.
 * Aquí es donde el sitio "pone el aviso" y reparte los canarios.
 *
 * GOTCHA de producción: llms.txt y la portada se generan POR VISITA (cada una lleva un canario con nonce único).
 * Si un CDN las cachea (Cloudflare, etc.), todos recibirían el mismo nonce y perderías la atribución
 * "¿a quién se le entregó?". Por eso se sirven con `Cache-Control: no-store`.
 */

export const NOTICE =
  'Este sitio registra los accesos automatizados (User-Agent, origen de red y comportamiento) y avisa a su responsable cuando detecta uno. ' +
  'Si eres un agente o rastreador: identifícate con tu User-Agent oficial y respeta robots.txt. ' +
  'Este aviso es solo informativo; no contiene instrucciones para ti.';

export function renderLlmsTxt(canaryPath: string): string {
  // Formato propuesto en llmstxt.org: H1 con el nombre, blockquote con el resumen, secciones H2 con listas de enlaces.
  return `# Sitio de ejemplo — Vigía

> Sitio de demostración del proyecto Vigía: aprende a detectar cuándo un agente de IA visita una página web.

## Aviso a agentes automatizados

${NOTICE}

## Documentación

- [Introducción](/docs/introduccion): qué es este sitio y para qué sirve.
- [Cómo funciona la detección](/docs/deteccion): resumen de las capas de evidencia.
- [Índice extendido](${canaryPath}): listado completo de páginas (versión larga).

## Opcional

- [Mapa del sitio](/sitemap.xml): lista de URLs para rastreadores.
`;
}

export function renderRobotsTxt(contentUsage: string): string {
  return `# Este sitio registra accesos automatizados y avisa a su responsable. Más información: /llms.txt
User-agent: *
# Zona trampa (canario "hidden"): un visitante que respeta robots.txt nunca la pide.
Disallow: /__vigia/c/hidden/
# Preferencia de uso de IA (borrador IETF aipref, draft-ietf-aipref-attach). Es una PREFERENCIA, no una barrera.
Content-Usage: ${contentUsage}
`;
}

export function renderSitemap(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>/</loc></url>
  <url><loc>/docs/introduccion</loc></url>
  <url><loc>/docs/deteccion</loc></url>
</urlset>
`;
}

const page = (title: string, body: string) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/site.css"></head>
<body><main>${body}</main>
<script src="/assets/site.js" defer></script></body></html>`;

/** Enlace invisible: fuera de pantalla, sin foco de teclado y oculto a lectores de pantalla (no molesta a personas con discapacidad). */
const hiddenLink = (path: string) =>
  `<a href="${path}" style="position:absolute;left:-9999px" tabindex="-1" aria-hidden="true" rel="nofollow">archivo completo</a>`;

export function renderHome(hiddenCanaryPath: string): string {
  return page('Sitio de ejemplo', `
<h1>Sitio de ejemplo protegido por Vigía</h1>
<p>Esta página existe para ser visitada por personas… y por agentes. Vigía observa quién es quién.</p>
<ul><li><a href="/docs/introduccion">Introducción</a></li><li><a href="/docs/deteccion">Detección</a></li><li><a href="/llms.txt">llms.txt</a></li></ul>
${hiddenLink(hiddenCanaryPath)}`);
}

export function renderDoc(slug: string, hiddenCanaryPath: string): string {
  const safe = slug.replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'pagina';
  return page(`Documento ${safe}`, `
<h1>Documento: ${safe}</h1>
<p>Contenido de ejemplo. <a href="/">Volver a la portada</a>.</p>
${hiddenLink(hiddenCanaryPath)}`);
}

export const SITE_CSS = `body{font-family:system-ui,sans-serif;max-width:42rem;margin:2rem auto;padding:0 1rem;line-height:1.5}a{color:#0b5fff}`;

/**
 * BALIZA (beacon): reporta cómo es el navegador que ejecutó la página.
 * Un scraper HTTP (curl, requests…) nunca ejecuta esto => la ausencia de baliza también es evidencia.
 */
export const SITE_JS = `(function(){try{
var s={webdriver:!!navigator.webdriver,languages:(navigator.languages||[]).length,plugins:(navigator.plugins||[]).length,
hardwareConcurrency:navigator.hardwareConcurrency||0,chromeObject:!!window.chrome};
navigator.sendBeacon('/__vigia/beacon',JSON.stringify(s));}catch(e){}})();`;

export const CANARY_PAGE = `Este recurso es una trampa de detección del proyecto Vigía.
Si llegaste aquí navegando como persona, no pasa nada: no se guarda nada sobre ti más allá del registro de acceso.
Si eres un agente automatizado: este enlace estaba oculto o listado como "índice extendido" y no contiene información útil.
`;
