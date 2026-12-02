# Investigación: ¿cómo saber cuándo un agente de IA visita (o "scrapea") un sitio?

> Fecha de la investigación: **2 de diciembre de 2026**. Los datos de este tema cambian rápido (nuevos bots, borradores de estándares,
> listas de IP). Cada afirmación lleva su fuente; lo que **no se pudo verificar** está marcado con ⚠.

## 0. Pregunta y conclusiones

**Pregunta de investigación:** ¿existe alguna forma de saber cuándo un agente de IA pide `llms.txt` —o, más en general, visita una página— para poder avisar al dueño del sitio?

**Conclusiones:**

1. **Detectar quién pide `llms.txt` es trivial** (es un archivo estático: queda en el log del servidor), pero **casi nadie lo pide**. Detectarlo no basta como estrategia.
2. **Detectar "agentes" en general es posible solo en parte.** Se divide en tres casos con soluciones distintas:
   - **Agentes que se identifican** (GPTBot, ClaudeBot, PerplexityBot…): se verifican con *User-Agent + IP publicada* (o firma criptográfica). Fiable.
   - **Scrapers que no se identifican**: se detectan por indicios (cabeceras, comportamiento, JavaScript, enlaces trampa). Probabilístico.
   - **Agentes con navegador real que se portan como persona**: hoy **no hay método fiable** con señales de servidor. Es un límite real, no un descuido.
3. **Un aviso tipo "se alertará al dueño" sí se puede poner** (en `llms.txt`, `robots.txt`, cabeceras), pero es **informativo, no vinculante**: sirve de disuasión y de constancia, no de barrera.

## 1. ¿Quién pide `llms.txt` en la práctica?

| Hallazgo | Fuente |
|---|---|
| Estudio de Ahrefs sobre **137.210 dominios** (tráfico de **mayo de 2026**): 28 % publica `llms.txt` (~38.000 dominios) y **el 97 % de esos archivos recibió cero peticiones** en el mes. | [Ahrefs](https://ahrefs.com/blog/llmstxt-study/) |
| Quién sí lo pide (parte de las peticiones totales): humanos 4 %; bots de IA 19,5 % en conjunto, de los cuales **agentes y herramientas de programación 10,5 %** (p. ej. Claude Code), **rastreadores de entrenamiento 5,3 %** (GPTBot ≈ 4,5 %, ClaudeBot ≈ 0,8 %), asistentes 2,5 %, bots de recuperación 1,1 %. Las herramientas de auditoría SEO y bots sin identificar piden más que cualquier bot de IA individual. | [Ahrefs](https://ahrefs.com/blog/llmstxt-study/) |
| Otras mediciones citadas por Optimizely: en una prueba de 90 días sobre un sitio con el archivo bien hecho, **84 de más de 62.100 visitas de bots de IA** tocaron `llms.txt` (≈ 0,1 %). | [Optimizely](https://www.optimizely.com/field-notes/articles/does-llms-txt-work/) |
| Ningún proveedor grande se ha comprometido a leerlo; OpenAI respeta `robots.txt` pero no declara usar `llms.txt`; Anthropic publica su propio `llms.txt` pero no dice que sus rastreadores lo usen. | [Ahrefs (qué es llms.txt)](https://ahrefs.com/pt/blog/what-is-llms-txt/) |

**Implicación para el diseño:** si el objetivo es "saber cuándo me scrapean", vigilar solo `llms.txt` deja casi todo afuera. Por eso Vigía mira **todas** las peticiones y usa `llms.txt` como una señal más (y como superficie para un canario).

## 2. Cómo se identifican los bots "honestos" (y cómo verificarlos)

Los operadores grandes separan sus bots por **propósito**, y esa distinción importa para decidir qué hacer:

| Operador | Bot | Propósito | ¿Verificable? |
|---|---|---|---|
| OpenAI | `GPTBot` | Entrenamiento | Sí: JSON de IP en `openai.com/gptbot.json` |
| OpenAI | `OAI-SearchBot` | Búsqueda en ChatGPT | Sí: `openai.com/searchbot.json` |
| OpenAI | `ChatGPT-User` | Acciones pedidas por una persona | Sí: `openai.com/chatgpt-user.json` |
| OpenAI | `OAI-AdsBot` (abril 2026) | Validar páginas de anuncios | ⚠ Sin archivo de IP publicado a junio de 2026 (según DataDome) |
| Anthropic | `ClaudeBot` / `Claude-User` / `Claude-SearchBot` | Entrenamiento / pedido por persona / búsqueda | Lista de IP publicada por Anthropic |
| Anthropic | navegador alojado con token `Claude-Agent` | Navegador **real** manejado por un agente | IP en `claude.com/.well-known/sail` (formato en borrador) |
| Perplexity | `PerplexityBot` / `Perplexity-User` | Indexación / pedido por persona | Sí: `perplexity.com/perplexitybot.json` y `perplexity-user.json` |
| Google | `Googlebot` | Búsqueda | DNS inverso + confirmación directa (FCrDNS) |

Fuentes: [OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic (crawlers)](https://support.claude.com/en/articles/8896518), [Anthropic (navegador alojado)](https://support.claude.com/en/articles/18234133), [Perplexity](https://docs.perplexity.ai/guides/bots), [Google](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests), [DataDome sobre OAI-AdsBot](https://datadome.co/bots/oai-adsbot/).

Datos verificados al leer las fuentes directamente:
- El JSON de OpenAI tiene la forma `{"creationTime": "...", "prefixes": [{"ipv4Prefix": "132.196.86.0/24"}, …]}` (lo probamos al leer `gptbot.json`; el parser del proyecto acepta esta forma).
- Anthropic aclara que **cualquiera puede enviar el mismo User-Agent**, así que hay que comprobar que la IP esté en la lista antes de creerle.
- OpenAI y Perplexity advierten que sus bots "pedidos por una persona" (`ChatGPT-User`, `Perplexity-User`) **pueden no regirse por `robots.txt`** igual que un rastreador automático.
- `Google-Extended` **no es un User-Agent**, solo un token de `robots.txt`: nunca aparece en tus logs ([fuente](https://dev.to/inxprncd/how-to-verify-an-ai-crawler-is-who-it-says-it-is-470e)).

**Regla práctica:** el User-Agent *identifica*; la IP (o DNS inverso, o firma) *verifica*. Sin la segunda parte, el User-Agent es solo una afirmación.

⚠ **No verificado:** el formato interno de `claude.com/.well-known/sail` (el contenido no fue legible al consultarlo) y la URL directa de la lista de IP de ClaudeBot. El script `update-ip-ranges` los trata como "mejor esfuerzo" y acepta una lista manual. Además, una fuente secundaria ([ppc.land](https://ppc.land/claudebot/)) indica que esos rangos caen en espacio de nube pública (Google Cloud / Azure), por lo que bloquear por IP sola es frágil: otra razón para combinar capas.

## 3. Los que NO se identifican: el caso Perplexity (2025)

Cloudflare publicó el **4 de agosto de 2025** que, tras bloquear los rastreadores declarados de Perplexity, observó tráfico con un User-Agent genérico que imitaba Chrome en macOS, desde **IP fuera de los rangos publicados** y rotando entre sistemas autónomos (ASN), a veces sin consultar `robots.txt`. Según Cloudflare: ~20–25 millones de peticiones diarias con el agente declarado y 3–6 millones con el disfrazado, repartidas en decenas de miles de dominios; lo detectaron con aprendizaje automático y señales de red, y retiraron a Perplexity de su lista de bots verificados ([Cloudflare](https://blog.cloudflare.com/perplexity-is-using-stealth-undeclared-crawlers-to-evade-website-no-crawl-directives/)). *Es la versión de Cloudflare de los hechos; úsala citándola como tal.*

**Lección:** User-Agent + IP solo atrapa a quien quiere ser atrapado. Para el resto hacen falta señales indirectas.

## 4. Identidad criptográfica: Web Bot Auth

- **Qué es:** el bot firma sus peticiones con una clave privada (HTTP Message Signatures, RFC 9421); el sitio verifica con la clave pública del operador. Cabeceras: `Signature-Agent`, `Signature-Input`, `Signature`; etiqueta `web-bot-auth`; algoritmo Ed25519; el directorio de claves va en `/.well-known/http-message-signatures-directory`.
- **Estado:** borrador del IETF (`draft-ietf-webbotauth-httpsig-protocol`, versiones -00 de sept. 2026 y -01 de oct. 2026; autores de Cloudflare y Google). Cloudflare lo integró a su programa de bots verificados en julio de 2025.
- **Por qué importa:** es la única capa que no se puede imitar copiando cabeceras ni prestando IP.
- **Límite:** solo identifica a quien **quiere** ser identificado, y hoy casi ningún agente firma.

Fuentes: [IETF draft](https://datatracker.ietf.org/doc/html/draft-ietf-webbotauth-httpsig-protocol), [documentación de Cloudflare](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth), [anuncio](https://blog.cloudflare.com/verified-bots-with-cryptography).

## 5. Detectar agentes que manejan un navegador real

- Los agentes con navegador (Playwright, Puppeteer, extensiones de Chrome) **ejecutan JavaScript y producen tráfico parecido al de una persona**; las señales de red se evaden con IP residenciales y las de navegador se "parchan" con herramientas *stealth*. Se recomienda **apilar capas** (red + navegador + comportamiento) ([cside](https://cside.com/blog/how-to-detect-bots)).
- `navigator.webdriver` ya no es confiable: desde Playwright 1.53, cuando lo maneja un agente (MCP), se reporta `false` ([DataDome](https://datadome.co/threat-research/how-browser-vendors-are-quietly-making-automation-harder-to-detect/)).
- Un agente puede manejar un Chrome *con ventana* sobre una pantalla virtual y eliminar todas las marcas de "headless" ([cside](https://cside.com/blog/detect-ai-agents-stealth-browsers)).
- Investigación académica: los agentes de IA con navegador se pueden **distinguir por huellas de comportamiento** (tecleo, scroll, mouse) ([FP-Agent, arXiv 2605.01247](https://arxiv.org/html/2605.01247v1)) y filtran inconsistencias en cabeceras (violaciones de reglas `Sec-Fetch`) ([arXiv 2606.20910](https://arxiv.org/pdf/2606.20910)). Requiere instrumentar el cliente, con costos de privacidad y falsos positivos.

**Conclusión:** con señales de servidor se atrapa lo básico; el resto exige análisis de comportamiento del lado del cliente (productos comerciales) o identidad voluntaria. Vigía lo muestra en el escenario `real-browser-agent`.

## 6. Trampas (honeypots)

Cloudflare lanzó **AI Labyrinth** (marzo 2025): enlaces invisibles con `nofollow` que llevan a páginas generadas; una persona no los sigue y un bot sí, así que quien los sigue se delata. Los propios bots ya buscan enlaces ocultos, por lo que es una capa más y no una solución ([Cloudflare](https://blog.cloudflare.com/ai-labyrinth/), [docs](https://developers.cloudflare.com/bots/additional-configurations/ai-labyrinth/)). Vigía implementa canarios con firma HMAC en dos superficies (dentro de `llms.txt` y enlace oculto + `Disallow`).

## 7. Preferencias y avisos: qué se puede "decir" a los agentes

- `robots.txt`: estándar de facto; los bots de los grandes operadores lo respetan (los "pedidos por persona" pueden no hacerlo).
- **IETF aipref** (`draft-ietf-aipref-vocab`, `-attach`): propone la cabecera `Content-Usage: train-ai=n` y una directiva equivalente en `robots.txt`. El borrador describe señales de **preferencia**; no establece obligatoriedad ([draft](https://datatracker.ietf.org/doc/html/draft-ietf-aipref-attach-04)).
- Un aviso dentro de `llms.txt` es texto que un agente puede leer, pero **no hay compromiso de que lo respete**. Vigía redacta el aviso como información al agente, sin tratar de manipularlo (ver [ADR-007](decisiones/ADR-007-aviso-informativo.md)).

## 8. Privacidad y marco legal (Chile)

Registrar IP y comportamiento de visitantes es tratar datos que **podrían** considerarse personales si permiten identificar a alguien. Por eso Vigía enmascara IP por defecto, guarda comportamiento solo en RAM y por 2 minutos, y no construye perfiles.

- La **Ley 21.719** (publicada el 13-dic-2024) modifica la Ley 19.628 y crea la Agencia de Protección de Datos Personales; su entrada en vigencia estaba fijada para el **1-dic-2026**.
- ⚠ **Estado a verificar:** el 28-oct-2026 el Senado aprobó un proyecto que la **posterga al 15-oct-2027** y pasó a la Cámara ([Garrigues](https://www.garrigues.com/es_ES/noticia/chile-redefine-marco-privacidad-ciberseguridad-nuevas-reglas-cumplimiento-cambios.md), [Cámara](https://camara.cl/transparencia/leydatospersonales.aspx)). No pudimos confirmar si se aprobó definitivamente.
- Esto es contexto técnico, **no asesoría legal**: si el sitio es de un cliente real, conviene consultar a un abogado.

## 9. Qué NO pudimos hacer / límites de este trabajo

- **No descargamos las listas reales de IP** (la red del entorno de desarrollo bloquea esos dominios). El script `update-ip-ranges` se probó contra un servidor local con el formato real de OpenAI; **ejecútalo en tu computador** para obtener las listas oficiales. Hasta entonces, el modo laboratorio usa rangos de documentación (RFC 5737).
- No se verificó el formato de `/.well-known/sail` (ver §2).
- **Capa TLS (JA3/JA4) no observada.** Herramientas de scraping como [Scrapling](https://github.com/d4vinci/Scrapling) incluyen un cliente HTTP que imita la huella TLS y las cabeceras de un navegador. Detectar la incoherencia entre «dice ser Chrome» y «su TLS no es el de Chrome» exige verla en el proxy o CDN, no en una aplicación Node. Es una capa que este prototipo no tiene (evaluación propia, no medición).
- Los pesos y umbrales del puntaje son **juicio de diseño**, no datos medidos (ver ejercicio de calibración en la guía de estudio).
- Las cifras de terceros (Ahrefs, Cloudflare, DataDome…) son de sus autores; se citan, no se reproducen como verdad propia.

## Fuentes consultadas

Ahrefs (estudio llms.txt, 2026) · Optimizely (¿funciona llms.txt?) · OpenAI (documentación de rastreadores) · Anthropic (rastreadores y navegador alojado) · Perplexity (guía de bots) · Google (verificación de rastreadores) · Cloudflare (Perplexity sigiloso, Web Bot Auth, bots verificados, AI Labyrinth) · IETF (webbotauth, aipref) · DataDome · cside · castle.io · arXiv 2605.01247 y 2606.20910 · Garrigues y Cámara de Diputados (Ley 21.719).
