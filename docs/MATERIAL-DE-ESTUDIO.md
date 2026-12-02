# Material de estudio: repositorios y lecturas relacionadas

Proyectos abiertos que trabajan sobre los mismos problemas que Vigía. Sirven para **comparar enfoques**, ver cómo lo resolvieron otros y encontrar ideas que este prototipo no cubre.

> **Cómo se armó esta lista:** búsqueda web el 2 de diciembre de 2026. Cada entrada se confirmó con su página o con resultados de búsqueda,
> pero **no se ejecutó ni se auditó el código de ninguno**, y el estado de mantenimiento puede haber cambiado: revisa la fecha del último commit y la licencia antes de usarlos o citarlos.

## 1. Verificar quién dice ser un bot (User-Agent + IP / DNS)

| Repositorio | Qué hace | Qué se aprende / relación con Vigía |
|---|---|---|
| [ai-robots-txt/ai.robots.txt](https://github.com/ai-robots-txt/ai.robots.txt) | Lista abierta de rastreadores de IA; genera `robots.txt`, `.htaccess`, y configuraciones para nginx, Caddy y HAProxy. | Es el catálogo «quién es quién» más usado. Vigía mantiene uno propio y pequeño (`src/catalog/bots.ts`); aquí se ve cómo se sostiene una lista a escala con contribuciones y CI. |
| [arcjet/well-known-bots](https://github.com/arcjet/well-known-bots) | JSON (MIT) con patrones de User-Agent y **método de verificación por bot**: DNS, CIDR, IP o Web Bot Auth. Fork de `crawler-user-agents`. | Muy cercano a nuestro `BotProfile.verification`. Buen contraste para el diseño del catálogo. |
| [monperrus/crawler-user-agents](https://github.com/monperrus/crawler-user-agents) | Lista JSON (MIT) de patrones de User-Agent de bots; paquetes para npm, Go y PyPI. | La base histórica de muchas listas. Muestra el límite de «solo User-Agent»: sirve para identificar, no para verificar. |
| [is-crawler (paquete PyPI)](https://pypi.org/project/is-crawler/) | Biblioteca Python: detecta crawlers por UA y los verifica con **DNS inverso confirmado (FCrDNS)** y rangos de IP sin conexión. | Equivale a `src/net/dns.ts` + `ipRanges.ts`. Útil para comparar la comprobación anti-suplantación. |
| [cnlangzi/knownbots](https://github.com/cnlangzi/knownbots) | Biblioteca Go que valida UA + rDNS/rangos oficiales y actualiza las listas en segundo plano. | Muestra la actualización automática de rangos, que aquí es el script manual `npm run update-ranges`. |
| [JohnPaton/bottica](https://github.com/JohnPaton/bottica) | Herramienta open source de verificación de tráfico de bots y crawlers. | Otro enfoque del mismo problema: separar bots «buenos» verificados del resto. |
| [ipanalytics/crawlerscope](https://github.com/ipanalytics/crawlerscope) | Conjunto de datos y panel de IP de crawlers (búsqueda, IA y *fetchers* disparados por usuarios), publicado como página estática. | Fuente de datos para contrastar rangos; proyecto joven (creado en mayo de 2026), con razón extra para verificar antes de depender de él. |

## 2. Identidad criptográfica (Web Bot Auth / firmas HTTP)

| Repositorio | Qué hace | Qué se aprende / relación con Vigía |
|---|---|---|
| [cloudflare/web-bot-auth](https://github.com/cloudflare/web-bot-auth) | Bibliotecas y ejemplos (TypeScript y Rust, Apache-2.0) para firmar y verificar peticiones: RFC 9421, huellas JWK y validación de directorios de claves. | La referencia de implementación. Vigía implementa un **subconjunto didáctico** (`src/crypto/webBotAuth.ts`); aquí está la versión completa, incluyendo el directorio de claves que nosotros reemplazamos por una lista estática (ADR-003). |
| [webbotauth/draft-ietf-webbotauth-httpsig-protocol](https://github.com/webbotauth/draft-ietf-webbotauth-httpsig-protocol) | Repositorio fuente de los borradores del IETF sobre firmas HTTP para bots y directorios de claves. | Para leer el estándar en su origen y seguir su evolución (siguen siendo borradores). |

## 3. Detección por navegador y comportamiento

| Repositorio | Qué hace | Qué se aprende / relación con Vigía |
|---|---|---|
| [fingerprintjs/BotD](https://github.com/fingerprintjs/BotD) | Biblioteca (MIT) que corre en el navegador y detecta automatización: Selenium, Puppeteer, Playwright, navegadores *headless*. | Comparable a nuestra baliza JS (`client-js`) pero mucho más completa. Su propia documentación distingue la versión libre de su servicio de pago: la señal del cliente por sí sola tiene techo. |
| [antoinevastel/fpscanner](https://github.com/antoinevastel/fpscanner) | Huella de navegador y detección de bots autoalojada, con validaciones cruzadas entre contextos. | Muestra por qué comprobar *coherencia* entre señales es más robusto que mirar una sola. |
| [okasi/bot-signal](https://github.com/okasi/bot-signal) | Detección en TypeScript con tres capas: comprobaciones instantáneas del navegador, comportamiento y datos de IP/servidor. | Muy parecida a la idea de «evidencia por capas con puntaje» de Vigía. Útil para comparar pesos y capas. |

## 4. Defensa activa: costo, trampas y laberintos

Estos proyectos van más allá de *observar y avisar* (decisión de ADR-001): hacen que el scraping **cueste más**. Tienen implicancias éticas y de operación que conviene leer antes de desplegarlos.

| Proyecto | Qué hace | Qué se aprende / relación con Vigía |
|---|---|---|
| [TecharoHQ/anubis](https://github.com/TecharoHQ/anubis) | Proxy inverso que exige una prueba de trabajo (*proof-of-work*) al navegador antes de dar acceso. | Un enfoque de costo en vez de detección. Límite documentado: hay informes de bots que lo superan (p. ej. Codeberg, agosto de 2025) y críticas por la carga en equipos lentos. |
| [amenyxia/Sarracenia](https://github.com/amenyxia/Sarracenia) | Tarpit anti-scrapers en Go, inspirado en Nepenthes. | Variante moderna del laberinto de páginas; comparar con nuestros canarios, que **detectan** pero no atrapan. |
| Nepenthes ([zadzmo.org/code/nepenthes](https://zadzmo.org/code/nepenthes/); copia en [Codeberg](https://codeberg.org/pinjontall94/nepenthes)) | *Tarpit* que sirve páginas infinitas generadas de forma determinista, cada una con muchos enlaces que vuelven al propio laberinto. | El origen de la idea. **No está en GitHub.** Su autor advierte que es agresivo: se pone detrás de un proxy y se enlaza solo en rutas que `robots.txt` prohíbe. |
| iocaine ([git.madhouse-project.org/iocaine/iocaine](https://git.madhouse-project.org/iocaine/iocaine)) | Generador de basura que el proxy inverso sirve solo a quien se identifica como crawler no deseado. | Combina bien con una detección como la de Vigía: primero se decide *quién es*, luego qué recibe. **No está en GitHub.** |

## 5. Del lado del scraper (para entender qué se evade)

Estudiar a quien evade ayuda a ver qué señales son frágiles. No son herramientas de defensa: se listan para **contrastar con la matriz de evasión** del laboratorio. Sus afirmaciones sobre qué evaden son del propio proyecto y no están verificadas de forma independiente.

| Repositorio | Qué hace | Qué se aprende / relación con Vigía |
|---|---|---|
| [d4vinci/Scrapling](https://github.com/d4vinci/Scrapling) | Framework de scraping en Python (BSD-3) con tres niveles de cliente: HTTP con huella TLS y cabeceras de navegador, navegador automatizado y navegador «sigiloso». Incluye servidor MCP para agentes de IA. | Inspiró los escenarios `http-client-impersonating-browser` y `stealth-browser-crawl`, que expusieron la debilidad corregida en [ADR-008](decisiones/ADR-008-tope-al-descuento-humano.md). Muestra por qué la capa TLS es un límite de este enfoque. |
| [daijro/camoufox](https://github.com/daijro/camoufox) | Compilación parcheada de Firefox que oculta señales de automatización y varía la huella de renderizado entre sesiones. | Explica por qué una baliza JS (`client-js`) solo atrapa lo básico: el comportamiento en el tiempo es más difícil de disimular. |

## 6. Lecturas complementarias

- **Estudio académico:** *Somesite I Used To Crawl: Awareness, Agency and Efficacy in Protecting Content Creators From AI Crawlers* ([arXiv 2411.15091](https://arxiv.org/html/2411.15091v1)) mide qué crawlers respetan `robots.txt`.
- **Borrador IETF:** [HTTP Message Signatures for automated traffic](https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/) (Web Bot Auth). Sigue siendo un borrador.
- **Guía práctica:** [Arcjet — cómo identificar agentes de IA y bots](https://arcjet.com/learn/identify-ai-agents-and-bots): trata el User-Agent como una afirmación y lo verifica con DNS inverso, rangos de IP y firmas.
- **Documentación de Cloudflare:** [Web Bot Auth](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth).
- **Contexto de prensa técnica:** [TechCrunch (marzo de 2025)](https://techcrunch.com/2025/03/27/open-source-devs-are-fighting-ai-crawlers-with-cleverness-and-vengeance) y [The Register sobre Anubis (julio de 2025)](https://www.theregister.com/2025/07/09/anubis_fighting_the_llm_hordes/) describen por qué proyectos de código abierto empezaron a defenderse.

## 7. Ejercicio sugerido

Elige **dos** repos de categorías distintas (por ejemplo `arcjet/well-known-bots` y `okasi/bot-signal`) y responde por escrito:

1. ¿Qué evidencia usa cada uno y cuál **no** usa?
2. ¿Qué escenario de nuestra matriz de evasión atraparía uno y no el otro?
3. ¿Qué decisión de Vigía (ver `docs/decisiones/`) tomarías distinto después de leerlos, y por qué?
4. Ejecuta `stealth-browser-crawl` con y sin el tope de [ADR-008](decisiones/ADR-008-tope-al-descuento-humano.md): ¿qué cambia y qué costo tiene para las personas reales?
