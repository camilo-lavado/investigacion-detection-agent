/**
 * CATÁLOGO DE AGENTES CONOCIDOS
 * =============================
 * QUÉ: una tabla de "bots que se presentan con nombre" y cómo comprobarlos.
 * POR QUÉ: la mayoría de los operadores grandes SÍ se identifican (User-Agent) y publican rangos de IP.
 *          Eso permite el método más fiable que existe hoy para bots "honestos": User-Agent + IP.
 * LÍMITE: solo cubre a quien quiere ser identificado. Un scraper "sigiloso" no aparece aquí
 *         (caso documentado: Cloudflare vs. Perplexity, agosto 2025 — ver docs/INVESTIGACION.md).
 *
 * Fuentes (consultadas el 2026-12-02):
 *  - OpenAI:     https://developers.openai.com/api/docs/bots   (GPTBot, OAI-SearchBot, ChatGPT-User; JSON de IPs)
 *  - Anthropic:  https://support.claude.com/en/articles/8896518 (ClaudeBot, Claude-User, Claude-SearchBot)
 *                https://support.claude.com/en/articles/18234133 (navegador alojado: token `Claude-Agent`, IPs en /.well-known/sail)
 *  - Perplexity: https://docs.perplexity.ai/guides/bots        (PerplexityBot, Perplexity-User; JSON de IPs)
 *  - Google:     https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests (DNS inverso)
 *
 * OJO: `Google-Extended` NO es un User-Agent: es solo un "token" de robots.txt. Nunca aparecerá en tus logs,
 *      así que no se puede detectar por esta vía (los rastreos los hace Googlebot). Por eso no está en la lista.
 */
import type { BotProfile } from '../types.ts';

export const BOT_CATALOG: BotProfile[] = [
  // ---- OpenAI -----------------------------------------------------------------------------------
  {
    id: 'gptbot', operator: 'OpenAI', token: 'GPTBot', category: 'training',
    verification: { kind: 'ip-ranges', key: 'openai-gptbot' },
    docs: 'https://developers.openai.com/api/docs/bots',
  },
  {
    id: 'oai-searchbot', operator: 'OpenAI', token: 'OAI-SearchBot', category: 'search',
    verification: { kind: 'ip-ranges', key: 'openai-searchbot' },
    docs: 'https://developers.openai.com/api/docs/bots',
  },
  {
    id: 'chatgpt-user', operator: 'OpenAI', token: 'ChatGPT-User', category: 'user-fetch',
    verification: { kind: 'ip-ranges', key: 'openai-chatgpt-user' },
    docs: 'https://developers.openai.com/api/docs/bots',
    note: 'Actúa a pedido de una persona; OpenAI advierte que robots.txt puede no aplicarle igual que a un rastreador automático.',
  },
  // ---- Anthropic --------------------------------------------------------------------------------
  {
    id: 'claudebot', operator: 'Anthropic', token: 'ClaudeBot', category: 'training',
    verification: { kind: 'ip-ranges', key: 'anthropic' },
    docs: 'https://support.claude.com/en/articles/8896518',
  },
  {
    id: 'claude-searchbot', operator: 'Anthropic', token: 'Claude-SearchBot', category: 'search',
    verification: { kind: 'ip-ranges', key: 'anthropic' },
    docs: 'https://support.claude.com/en/articles/8896518',
  },
  {
    id: 'claude-user', operator: 'Anthropic', token: 'Claude-User', category: 'user-fetch',
    verification: { kind: 'ip-ranges', key: 'anthropic' },
    docs: 'https://support.claude.com/en/articles/8896518',
  },
  {
    // Navegador REAL (Chrome) que lleva el token extra `Claude-Agent` en su User-Agent.
    id: 'claude-agent', operator: 'Anthropic', token: 'Claude-Agent', category: 'agent-browser',
    verification: { kind: 'ip-ranges', key: 'anthropic-sail' },
    docs: 'https://support.claude.com/en/articles/18234133',
    note: 'Formato de la lista de IPs: borrador draft-kelley-webbotauth-sail-00 (aún no es estándar).',
  },
  // ---- Perplexity -------------------------------------------------------------------------------
  {
    id: 'perplexitybot', operator: 'Perplexity', token: 'PerplexityBot', category: 'search',
    verification: { kind: 'ip-ranges', key: 'perplexity-bot' },
    docs: 'https://docs.perplexity.ai/guides/bots',
  },
  {
    id: 'perplexity-user', operator: 'Perplexity', token: 'Perplexity-User', category: 'user-fetch',
    verification: { kind: 'ip-ranges', key: 'perplexity-user' },
    docs: 'https://docs.perplexity.ai/guides/bots',
  },
  // ---- Otros: solo existe el User-Agent (no hay cómo verificar) ---------------------------------
  {
    id: 'ccbot', operator: 'Common Crawl', token: 'CCBot', category: 'training',
    verification: { kind: 'none' }, docs: 'https://commoncrawl.org/ccbot',
  },
  {
    id: 'bytespider', operator: 'ByteDance', token: 'Bytespider', category: 'training',
    verification: { kind: 'none' }, docs: 'https://www.searchenginejournal.com/ai-crawler-user-agents-list/',
  },
  {
    id: 'meta-externalagent', operator: 'Meta', token: 'meta-externalagent', category: 'training',
    verification: { kind: 'none' }, docs: 'https://www.searchenginejournal.com/ai-crawler-user-agents-list/',
  },
  {
    id: 'claude-code', operator: 'Anthropic', token: 'claude-code', category: 'coding-agent',
    verification: { kind: 'none' }, docs: 'https://ahrefs.com/blog/llmstxt-study/',
    note: 'OBSERVADO (no documentado): el estudio de Ahrefs (mayo 2026) lo ve entre quienes más piden llms.txt. El User-Agent exacto puede variar.',
  },
  // ---- Ejemplo de verificación por DNS inverso (no es IA, es el método clásico) -----------------
  {
    id: 'googlebot', operator: 'Google', token: 'Googlebot', category: 'search',
    verification: { kind: 'rdns', suffixes: ['.googlebot.com', '.google.com', '.googleusercontent.com'] },
    docs: 'https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests',
  },
];

/**
 * Librerías HTTP genéricas. No son una "identidad de IA", pero un humano casi nunca navega con ellas:
 * son evidencia de automatización (a veces legítima: un desarrollador probando con curl).
 */
export const HTTP_LIBRARY_TOKENS = [
  'curl/', 'wget/', 'python-requests', 'python-httpx', 'aiohttp', 'scrapy', 'go-http-client',
  'node-fetch', 'undici', 'axios/', 'okhttp', 'java/', 'libwww-perl', 'httpclient', 'postmanruntime',
];

export function matchBot(userAgent: string): BotProfile | undefined {
  const ua = userAgent.toLowerCase();
  return BOT_CATALOG.find((b) => ua.includes(b.token.toLowerCase()));
}

export function matchHttpLibrary(userAgent: string): string | undefined {
  const ua = userAgent.toLowerCase();
  return HTTP_LIBRARY_TOKENS.find((t) => ua.includes(t));
}
