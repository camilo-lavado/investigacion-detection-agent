/**
 * SEÑALES DE HUELLA Y COMPORTAMIENTO (sirven aunque el bot NO se identifique)
 * ===========================================================================
 * Estas capas atrapan lo que las de identidad no pueden: scrapers sin nombre. Son PROBABILÍSTICAS:
 * ninguna es prueba, por eso suman puntaje en vez de dar un veredicto por sí solas (ADR-002).
 */
import { kindOf } from '../store/behaviorStore.ts';
import type { Signal } from '../engine/context.ts';

// ---------------------------------------------------------------------------------------------------
export const headerConsistency: Signal = ({ facts, userAgent }) => {
  const base = {
    id: 'header-consistency',
    title: 'Coherencia de cabeceras',
    why: 'Un Chrome real envía siempre un conjunto de cabeceras (accept-language, sec-fetch-*, sec-ch-ua). Un script que solo copia el User-Agent suele olvidarlas.',
    limits: 'Quien copia TODAS las cabeceras de un Chrome real la supera. Los agentes que manejan un navegador real (Playwright, Chrome con extensión) las envían correctamente.',
  };
  const h = facts.headers;
  const reasons: string[] = [];
  let weight = 0;

  if (/headlesschrome/i.test(userAgent)) {
    weight += 45;
    reasons.push('El User-Agent contiene "HeadlessChrome" (navegador sin ventana, típico de automatización).');
  }

  const claimsChrome = /Chrome\/(\d+)/.exec(userAgent) && !/Edg\/|OPR\//.test(userAgent);
  const claimsBrowser = /^Mozilla\//.test(userAgent) && /(Chrome|Firefox|Safari)\//.test(userAgent);
  if (claimsBrowser) {
    let inconsistent = 0;
    if (!h['accept-language']) { inconsistent += 10; reasons.push('Se presenta como navegador pero no envía accept-language.'); }
    if (claimsChrome && !h['sec-fetch-mode']) { inconsistent += 10; reasons.push('Dice ser Chrome pero falta sec-fetch-mode.'); }
    if (claimsChrome && !h['sec-ch-ua']) { inconsistent += 10; reasons.push('Dice ser Chrome pero falta sec-ch-ua.'); }
    if (h['accept'] === '*/*') { inconsistent += 10; reasons.push('Un navegador pide páginas con un Accept específico, no con */*.'); }
    weight += Math.min(inconsistent, 35);
  }

  // Evidencia a FAVOR de una persona (débil y falsificable): navegación iniciada por el usuario.
  if (claimsBrowser && h['sec-fetch-user'] === '?1' && h['sec-fetch-dest'] === 'document' && h['accept-language']) {
    weight -= 15;
    reasons.push('Cabeceras de navegación iniciada por una persona (sec-fetch-user: ?1).');
  }

  return {
    ...base, fired: weight !== 0, weight,
    evidence: reasons.length ? reasons.join(' ') : 'Sin anomalías de cabeceras.',
  };
};

// ---------------------------------------------------------------------------------------------------
const MACHINE_FILES = new Set(['/llms.txt', '/llms-full.txt', '/robots.txt', '/sitemap.xml', '/ai.txt']);

export const machineResource: Signal = ({ facts }) => {
  const isMachine = MACHINE_FILES.has(facts.path) || facts.path.startsWith('/.well-known/');
  return {
    id: 'machine-resource',
    title: 'Recurso pensado para máquinas',
    fired: isMachine,
    weight: isMachine ? 25 : 0,
    evidence: isMachine ? `Pidió ${facts.path}, un archivo que casi nadie abre navegando.` : `${facts.path} es una página normal.`,
    why: 'llms.txt, robots.txt y sitemap.xml existen para software. Pedirlos es una pista (no una prueba).',
    limits: 'También los piden personas curiosas, SEOs y desarrolladores probando: por eso pesa poco y no basta para alertar por sí sola. Además, hoy casi ningún rastreador de IA pide llms.txt (estudio Ahrefs 2026: 97% de los llms.txt no recibió ninguna petición).',
  };
};

// ---------------------------------------------------------------------------------------------------
export const honeypot: Signal = ({ facts, deps }) => {
  const base = {
    id: 'honeypot',
    title: 'Trampa (canario)',
    why: 'Nadie llega a una URL con firma secreta por casualidad. Si la pidió, la obtuvo leyendo el contenido (llms.txt o el HTML) y siguiendo el enlace.',
    limits: 'Solo atrapa a quien SIGUE enlaces. Un agente que lee llms.txt y no navega más, o que pide solo la página que le interesa, no la toca. Además los bots modernos ya buscan enlaces ocultos.',
  };
  const c = deps.canaries.check(facts.path);
  if (!c.valid) return { ...base, fired: false, weight: 0, evidence: 'No es una URL de canario.' };

  const to = c.issuedTo;
  const lineage = to
    ? to.ip === facts.ip
      ? `La misma IP (${to.ip}) había recibido este enlace en ${to.path}.`
      : `Este enlace se le entregó a ${to.ip} (${to.path}) pero lo pide ${facts.ip}: el contenido fue RETRANSMITIDO a otra infraestructura.`
    : 'No recordamos a quién se entregó (reinicio o expiración).';
  const where = c.surface === 'llms' ? 'listado dentro de /llms.txt' : 'enlace oculto en el HTML y prohibido en robots.txt';
  return {
    ...base, fired: true, weight: c.surface === 'hidden' ? 80 : 70,
    evidence: `Visitó el canario (${where}). ${lineage}`,
    data: { surface: c.surface, nonce: c.nonce, relayed: to ? to.ip !== facts.ip : undefined },
  };
};

// ---------------------------------------------------------------------------------------------------
export const behavior: Signal = ({ facts, deps }) => {
  const base = {
    id: 'behavior',
    title: 'Comportamiento (ritmo y patrón)',
    why: 'Una persona lee, hace pausas irregulares y su navegador baja CSS/JS/imágenes. Un scraper simple pide solo HTML, rápido y a intervalos casi iguales.',
    limits: 'Un agente con navegador real que carga todo y espera tiempos "humanos" pasa desapercibido. Y varias personas detrás de una misma IP (NAT) pueden parecer un solo cliente muy activo.',
  };
  const recent = deps.behavior.recent(facts.ip, facts.ts);
  const lastMinute = recent.filter((e) => e.ts >= facts.ts - 60_000);
  const htmlCount = recent.filter((e) => e.kind === 'html').length;
  const assetCount = recent.filter((e) => e.kind === 'asset').length;

  const reasons: string[] = [];
  let weight = 0;

  if (lastMinute.length >= 100) { weight += 40; reasons.push(`${lastMinute.length} peticiones en 60 s (ritmo inhumano).`); }
  else if (lastMinute.length >= 30) { weight += 25; reasons.push(`${lastMinute.length} peticiones en 60 s (muy alto).`); }

  if (htmlCount >= 3 && assetCount === 0) { weight += 20; reasons.push(`${htmlCount} páginas HTML y 0 recursos (CSS/JS/imágenes): no es un navegador renderizando.`); }

  const times = recent.filter((e) => e.kind === 'html').map((e) => e.ts);
  if (times.length >= 6) {
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    if (mean < 10_000 && sd / Math.max(mean, 1) < 0.15) { weight += 15; reasons.push(`Intervalos casi idénticos (≈${Math.round(mean)} ms ± ${Math.round(sd)}): cadencia de máquina.`); }
  }

  return {
    ...base, fired: weight > 0, weight,
    evidence: reasons.length ? reasons.join(' ') : `Ritmo normal (${recent.length} peticiones recientes, ${assetCount} recursos).`,
    data: { recent: recent.length, html: htmlCount, assets: assetCount, kind: kindOf(facts.path) },
  };
};

// ---------------------------------------------------------------------------------------------------
export const clientJs: Signal = ({ facts, deps }) => {
  const base = {
    id: 'client-js',
    title: 'Baliza de JavaScript del navegador',
    why: 'Nuestra página incluye un script que reporta si el navegador está automatizado (navigator.webdriver). Un scraper HTTP simple jamás ejecuta JavaScript.',
    limits: 'Playwright/Puppeteer con modo "stealth" pone webdriver en false (desde Playwright 1.53 los agentes MCP lo hacen por defecto). Es una carrera armamentista: sirve contra lo básico.',
  };
  const b = deps.beacons.get(facts.ip, facts.ts);
  const recent = deps.behavior.recent(facts.ip, facts.ts);
  const html = recent.filter((e) => e.kind === 'html').length;

  if (!b) {
    if (html >= 3) return { ...base, fired: true, weight: 15, evidence: `Pidió ${html} páginas y NUNCA ejecutó el script de la página (sin JavaScript).` };
    return { ...base, fired: false, weight: 0, evidence: 'Aún no hay baliza para esta IP (normal en las primeras visitas).' };
  }
  const reasons: string[] = [];
  let weight = 0;
  if (b.webdriver) { weight += 50; reasons.push('navigator.webdriver = true (el navegador se declara automatizado).'); }
  if (b.languages === 0) { weight += 20; reasons.push('navigator.languages vacío (los navegadores reales tienen idiomas).'); }
  if (!b.webdriver && b.languages > 0 && b.chromeObject) { weight -= 15; reasons.push('JavaScript ejecutado y sin marcas de automatización (evidencia débil a favor de una persona).'); }
  return { ...base, fired: weight !== 0, weight, evidence: reasons.join(' ') || 'Baliza recibida sin anomalías.' };
};
