# ADR-003 · Verificar bots por IP/DNS y fallar hacia la desconfianza

**Estado:** aceptada · **Capa:** identidad (`src/net`, `src/signals/identity.ts`)

## Contexto
Los operadores grandes publican rangos de IP (OpenAI, Perplexity, Anthropic) o permiten DNS inverso (Google). El User-Agent solo dice quién *afirma* ser.

## Decisión
- Verificación = **User-Agent + origen de red**. Dos mecanismos: rangos CIDR publicados y DNS inverso confirmado (FCrDNS).
- **Si no hay rangos cargados para un bot, el resultado es "no verificable" (`unverified-agent`), jamás "verificado".**
- Los rangos se cargan desde un archivo generado por `npm run update-ranges` (las listas cambian). En modo laboratorio se usan rangos **de documentación** (RFC 5737) para no confundirlos con IP reales.
- La IP usada es la **de la conexión TCP**; `X-Forwarded-For` solo se lee con proxies propios declarados (`TRUST_PROXY_HOPS`) y de derecha a izquierda.
- Se normaliza `::ffff:a.b.c.d` (IPv4 dentro de IPv6): sin eso todo bot real parecería suplantado.

## Por qué
- Un archivo vacío o una descarga fallida no debe convertir a todos en "bots de confianza".
- En FCrDNS el paso de confirmación directa es obligatorio: el dueño de una IP controla su PTR y podría escribir "googlebot.com" ahí, pero no puede hacer que googlebot.com apunte a su IP.

## Consecuencias
- Hay que refrescar las listas periódicamente (cron).
- Bots sin forma de verificación (CCBot, Bytespider…) quedan como "declarados, no verificables": honesto, y el dueño decide.
- Límite: bots sigilosos no se declaran, así que no hay nada que verificar (caso Perplexity 2025).
