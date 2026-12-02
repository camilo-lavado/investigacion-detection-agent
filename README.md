# 🛰️ Vigía — detectar cuándo un agente de IA visita tu sitio

Proyecto de aprendizaje (tarea de investigación): **¿hay forma de saber cuándo un agente llama a `llms.txt` — o simplemente visita una página — y avisar al dueño?**

**Sí, con límites.** Este repo lo demuestra con un prototipo **interactivo**, con pruebas y comentarios que explican *qué* se hizo, *cómo*, *por qué* y *qué decisiones* se tomaron.

![Panel del laboratorio](docs/img/panel-laboratorio.png)

## Empezar (2 minutos)

Requisitos: **Node ≥ 22.18** (ejecuta TypeScript directamente, sin compilar).

```bash
npm install
npm run lab      # → http://localhost:3000/lab
npm test         # 67 pruebas (unitarias + 20 escenarios de extremo a extremo)
```

El **laboratorio** (`/lab`) tiene cuatro pestañas: *Laboratorio* (ejecuta visitantes simulados y mira la evidencia), *Pruébalo tú* (arma tu propia petición), *Matriz de evasión* (qué señal atrapa a quién… y a quién nadie) y *Cómo funciona*.

## Qué hace, en una imagen

```
petición ─► normalizar (IP confiable) ─► 8 señales de evidencia ─► identidad + puntaje ─► veredicto + severidad
                                                                                         │
                                                  alerta al dueño · aviso en cabeceras · (bloqueo opcional)
```

| Capa de evidencia | Pregunta que responde | Se evade… |
|---|---|---|
| User-Agent | ¿Quién *dice* ser? | copiándolo |
| IP / DNS inverso | ¿Es quien dice ser? | no declarándose |
| Firma Web Bot Auth | ¿Tiene la clave privada? | (no; pero casi nadie firma) |
| Cabeceras | ¿Parece un navegador real? | copiando todas |
| Recurso de máquina | ¿Pidió `llms.txt`/`robots.txt`? | es débil: hay humanos curiosos |
| Canario (honeypot) | ¿Leyó y siguió un enlace trampa? | no siguiendo enlaces |
| Comportamiento | ¿Ritmo y patrón de máquina? | navegador real con tiempos humanos |
| Baliza JS | ¿Ejecuta JS? ¿`webdriver`? | modo *stealth* |

## Resultado de los escenarios (todos verificados por pruebas automáticas)

| Visitante simulado | Veredicto |
|---|---|
| Persona con Chrome / persona abre `/llms.txt` | probable humano (sin alerta) |
| GPTBot / ClaudeBot / ChatGPT-User / navegador `Claude-Agent` desde IP publicada | **agente verificado** |
| Dice ser GPTBot desde otra IP | **suplantación** (severidad alta) |
| CCBot (sin forma de verificar) | agente declarado, **no verificable** |
| curl a `/llms.txt`, script de Python en ráfaga, Chrome headless | automatizado probable |
| Scraper que copia cabeceras pero no carga recursos | sospechoso |
| Rastreador sin identificar que sigue el enlace de `llms.txt` / un enlace oculto | automatizado probable (por el **canario**) |
| Agente firmado (Web Bot Auth) | **verificado criptográficamente** |
| Firma ajena o repetida (replay) | sospechoso |
| ⚠ **Agente con navegador real que imita a una persona** | **probable humano → límite real del enfoque** |

## Documentación

- 📚 [`docs/INVESTIGACION.md`](docs/INVESTIGACION.md) — investigación con fuentes, datos y lo que **no** se pudo verificar.
- 🎓 [`docs/GUIA-DE-ESTUDIO.md`](docs/GUIA-DE-ESTUDIO.md) — orden de lectura, glosario, 9 ejercicios y 10 preguntas de repaso.
- 🔗 [`docs/MATERIAL-DE-ESTUDIO.md`](docs/MATERIAL-DE-ESTUDIO.md) — repositorios y lecturas de otros proyectos que atacan el mismo problema, para comparar enfoques.
- 🧭 [`docs/decisiones/`](docs/decisiones/) — 9 decisiones de diseño (ADR): qué se eligió, por qué y qué se descartó.
- Los comentarios del código explican **QUÉ / POR QUÉ / LÍMITE** de cada pieza.

## Usarlo "en serio" (modo normal)

```bash
npm run update-ranges                 # descarga las listas oficiales de IP (hazlo en tu computador)
IP_RANGES_FILE=data/ip-ranges.json ALERT_WEBHOOK_URL=https://hooks.slack.com/... npm start
```

> En Windows (PowerShell) las variables se definen antes: `$env:IP_RANGES_FILE="data/ip-ranges.json"; npm start`.

Variables en [`.env.example`](.env.example). Puntos de seguridad que importan:
- `TRUST_PROXY_HOPS` debe coincidir con **tus** proxies (Caddy/Cloudflare). Si no, la IP puede ser falsa y toda la verificación se cae.
- Las IP se **enmascaran** por defecto en registros y alertas.
- Nunca actives `LAB_MODE=1` en un servidor público (permite fijar la IP con una cabecera).
- Por defecto **no se bloquea nada**; `BLOCK_SPOOFED=1` solo bloquea suplantaciones confirmadas.

## Límites (léelos antes de citar este trabajo)

- Es un **prototipo de aprendizaje**; los pesos y umbrales del puntaje son juicio de diseño, no datos medidos.
- Los rangos de IP del laboratorio son **de demostración** (RFC 5737). Las listas reales se descargan con `update-ranges`; el script se probó con un servidor local y el formato real de OpenAI, pero **no contra los servidores reales** desde el entorno donde se construyó.
- El formato de `claude.com/.well-known/sail` no se pudo verificar; Anthropic requiere lista manual (ver script).
- El soporte de Web Bot Auth es mínimo a propósito (ver ADR-004). El estándar sigue siendo un borrador.
- Un aviso en `llms.txt` **no es vinculante**. Esto no es asesoría legal (ver `INVESTIGACION.md` §8 sobre datos personales).

## Estructura

```
src/
  types.ts  config.ts  app.ts  index.ts
  catalog/   bots conocidos y cómo verificarlos
  net/       CIDR, IP del cliente, rangos publicados, DNS inverso
  crypto/    Web Bot Auth (firmas Ed25519, anti-replay)
  signals/   las 8 señales de evidencia
  engine/    combina señales → identidad, puntaje, veredicto
  store/     comportamiento (RAM), canarios, bitácora
  alerts/    umbral + enfriamiento + destinos (consola, archivo, webhook)
  web/       servidor, sitio de ejemplo, rutas del laboratorio
  lab/       escenarios, simulador, panel (ui.html)
test/        67 pruebas  ·  scripts/  actualizar rangos de IP  ·  docs/
```

Cero dependencias en tiempo de ejecución: solo Node. `typescript` y `@types/node` son para revisar tipos.
