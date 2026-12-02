# Guía de estudio: qué se hizo, cómo, por qué, y cómo mitiga el problema

## 1. El problema en una frase

> Un sitio quiere saber **cuándo lo visita un agente de IA** (no solo cuándo lee `llms.txt`) y **avisar a su dueño**.

Por qué es difícil: en HTTP todo lo que declara un visitante (User-Agent, cabeceras) **lo escribe el visitante**. Hay que juntar pistas de varias capas y aceptar que ninguna es perfecta.

## 2. Mapa mental: tres tipos de visitante, tres respuestas

| Tipo de visitante | Ejemplo | Cómo se atrapa | Qué tan fiable |
|---|---|---|---|
| **Se identifica** | GPTBot, ClaudeBot, PerplexityBot | User-Agent **+** IP publicada (o firma) | Alta |
| **No se identifica** | scraper con UA de Chrome falso | cabeceras, comportamiento, JS, canarios | Media (probabilística) |
| **Navegador real que imita personas** | agente con Chrome real | casi nada con señales de servidor | Baja: **límite real** |

## 3. Cómo leer el código (en este orden)

| # | Archivo | Qué aprendes |
|---|---|---|
| 1 | `src/types.ts` | El vocabulario: señal, identidad, puntaje, veredicto |
| 2 | `src/catalog/bots.ts` | Qué bots existen y cómo verifica cada operador |
| 3 | `src/net/cidr.ts`, `clientIp.ts` | Comparar IP con rangos; **cuál IP creerle** (`X-Forwarded-For`) |
| 4 | `src/net/ipRanges.ts`, `dns.ts` | Listas oficiales y DNS inverso confirmado |
| 5 | `src/crypto/webBotAuth.ts` | Firmas Ed25519, anti-replay, qué debe cubrir la firma |
| 6 | `src/signals/identity.ts` | Las 3 capas de identidad |
| 7 | `src/signals/traffic.ts` | Huellas, comportamiento, canarios, JS |
| 8 | `src/engine/analyze.ts` | Cómo se combinan en identidad + puntaje + veredicto |
| 9 | `src/alerts/alerter.ts` | Umbral, enfriamiento, destinos |
| 10 | `src/web/server.ts` | La tubería completa de una petición |
| 11 | `src/lab/scenarios.ts` + `test/` | Historias ejecutables = la especificación |

## 4. Cómo usar el laboratorio

```bash
npm install
npm run lab          # abre http://localhost:3000/lab
```

1. **Laboratorio:** ejecuta "Persona con Chrome" y luego "GPTBot verdadero". Compara el puntaje y la identidad.
2. Ejecuta **"Suplantación"**: mismo User-Agent que GPTBot, otra IP. Ve cómo el veredicto pasa de *verificado* a *suplantado*.
3. Ejecuta **dos veces seguidas** el mismo escenario: la segunda alerta se **suprime** (enfriamiento).
4. **Pruébalo tú:** combina User-Agent, IP y cabeceras; observa qué capa reacciona.
5. **Matriz de evasión:** mira qué señal atrapa a quién y las filas rojas (lo que **nadie** atrapa).

## 5. Qué decisiones se tomaron y por qué (resumen; detalle en `docs/decisiones/`)

| Decisión | Por qué | ADR |
|---|---|---|
| Observar y alertar; bloquear solo suplantaciones y apagado por defecto | Falsos positivos cuestan más que falsos negativos; no revelar cómo se detecta | 001 |
| Evidencia por capas, identidad separada del puntaje | Ninguna señal basta; el User-Agent no prueba nada | 002 |
| Sin rangos cargados ⇒ "no verificable", nunca "verificado" | Fallar hacia la desconfianza | 003 |
| Firmas con lista de confianza, sin descargar claves de URLs | Evitar SSRF; defensas anti-replay | 004 |
| Canarios con HMAC, dos superficies, nonce por entrega | No se pueden fabricar; atribuyen **quién** leyó | 005 |
| RAM, ventana corta, topes, IP enmascaradas | Privacidad y resistencia a agotar memoria | 006 |
| Aviso informativo, no instrucciones al agente | La manipulación no es protección legítima | 007 |
| Tope al descuento «a favor de una persona» (40 %) | Lo barato de forjar no debe cancelar evidencia de comportamiento; descubierto al medir un navegador sigiloso | 008 |
| Panel tipo cuaderno con ruta guiada y «adivina primero» | Reducir la carga cognitiva: lo simple primero, detalles bajo demanda | 009 |

## 6. Cómo mitiga el problema (y cómo NO)

**Lo que sí hace**
- **Visibilidad:** cada visita queda registrada con la evidencia que la sustenta.
- **Aviso al dueño** con umbral y enfriamiento, para que la alerta se lea y no se silencie.
- **Disuasión y constancia:** aviso en `llms.txt`, `robots.txt` y cabeceras; preferencia `Content-Usage`.
- **Distinguir propósitos:** un bot de entrenamiento no es lo mismo que uno pedido por una persona.
- **Detectar suplantación:** convierte "dice ser GPTBot" en "miente".

**Lo que NO hace (y está bien decirlo)**
- No impide el scraping: un aviso no es una barrera.
- No detecta agentes con navegador real que se portan como personas.
- No sustituye medidas de infraestructura (CDN/WAF) ni acciones legales.

## 7. Glosario

- **Crawler / scraper:** software que descarga páginas automáticamente.
- **User-Agent (UA):** cabecera con el "nombre" del cliente. Texto libre.
- **CIDR:** forma de escribir un rango de IP (`203.0.113.0/24`).
- **FCrDNS:** DNS inverso **confirmado** con DNS directo.
- **PTR:** registro DNS inverso (IP → nombre).
- **Honeypot / canario:** recurso trampa que solo toca quien no debería.
- **Replay:** reenviar una petición legítima capturada.
- **Nonce:** valor de un solo uso.
- **SSRF:** hacer que un servidor visite una URL elegida por un atacante.
- **Falso positivo / negativo:** acusar a un inocente / no ver a un culpable.
- **llms.txt:** archivo propuesto con un resumen del sitio pensado para modelos de lenguaje.
- **Web Bot Auth:** borrador IETF para que bots firmen sus peticiones.

## 8. Ejercicios (de fácil a difícil)

1. **Leer el veredicto.** Ejecuta `curl-llms`. ¿Qué dos señales suman 60? ¿Por qué el umbral de "automatizado" es 60 y no 70? Cambia `THRESHOLDS.automated` a 70 en `src/engine/analyze.ts`, corre `npm test` y explica qué escenario se rompe.
2. **Agregar un bot.** Añade `Applebot-Extended` o `Amazonbot` al catálogo (`src/catalog/bots.ts`) con `verification: {kind:'none'}`. Escribe un test en `test/engine.test.ts`.
3. **Cambiar una política.** Haz que `chatgpt-user` (pedido por persona) **no** genere alerta aunque `ALERT_MIN_SEVERITY=info`. ¿Dónde está la decisión? (`severityFor`).
4. **Nueva señal.** Crea una señal que sume puntaje si la petición **no** trae `accept-encoding`. Agrégala a `SIGNALS` y a la matriz (`SIGNAME` en `ui.html`). ¿Qué falsos positivos podría tener?
5. **Calibración.** Los pesos son una apuesta. Diseña un experimento: junta logs reales de tu sitio, etiqueta 50 visitas a mano (¿humano/bot?) y mide con qué umbral se equivoca menos. ¿Qué es peor para tu sitio, un falso positivo o un falso negativo?
6. **Romperlo a propósito.** Quita el paso de confirmación directa en `verifyFcrDns` y escribe el test que demuestre el ataque de PTR falsificado (ya existe uno: ¿falla ahora?).
7. **Un destino de alerta nuevo.** Escribe un `AlertSink` para Telegram (necesita `chat_id`) y pruébalo con un servidor local.
8. **Extensión de seguridad.** Implementa un resolvedor dinámico de claves para Web Bot Auth **sin** abrir un SSRF (lista de orígenes permitidos, límite de tamaño, timeout, caché).
9. **Medición real.** Despliega el sitio en un VPS detrás de Caddy (`TRUST_PROXY_HOPS=1`), deja `llms.txt` publicado una semana y reporta: ¿quién lo pidió? ¿cuántos eran humanos?

## 9. Preguntas de repaso

Para comprobar que se entendió el trabajo. Entre paréntesis va la pista del razonamiento, no un guion.

1. ¿Por qué no basta con mirar quién pide `llms.txt`? *(casi nadie lo pide; Ahrefs 2026: 97 % de los archivos sin visitas)*
2. ¿Por qué el User-Agent no prueba identidad y qué sí lo hace? *(IP publicada, DNS inverso confirmado o firma criptográfica)*
3. ¿Por qué "sin rangos cargados" produce "no verificable" y no "verificado"? *(fallar hacia la desconfianza)*
4. ¿Qué detecta un canario que no detecta nada más? *(que el agente leyó el contenido y siguió enlaces; y si lo retransmitió)*
5. ¿Qué agente **no** detectaría este sistema? *(navegador real con comportamiento humano)* ¿Y qué haría falta para detectarlo?
6. ¿Por qué el servidor no le dice al visitante su puntaje? *(revelar el método ayuda a evadirlo)*
7. ¿Por qué el aviso en `llms.txt` no es una barrera? *(es texto; nada obliga a respetarlo)* ¿Por qué no se escribieron instrucciones al agente? *(ADR-007)*
8. ¿Qué riesgos de privacidad tiene el sistema y cómo se limitaron? *(IP enmascaradas, RAM, ventana corta, topes)*
9. ¿Qué pasaría si un CDN cachea `llms.txt`? *(todos comparten nonce: se pierde la atribución)*
10. ¿Cuál es el mayor riesgo de configuración? *(`X-Forwarded-For` mal confiado: la IP falsa rompe toda la verificación)*

## 10. Para seguir estudiando

Compara este prototipo con otros proyectos abiertos en [`MATERIAL-DE-ESTUDIO.md`](MATERIAL-DE-ESTUDIO.md): hay un ejercicio de comparación al final.

## 11. Honestidad sobre el alcance

Esto es un **prototipo de aprendizaje**: los pesos son juicio de diseño, los rangos de IP del laboratorio son de demostración, el soporte de Web Bot Auth es mínimo a propósito y el formato `/.well-known/sail` no pudo verificarse. Está pensado para entender el problema y sus límites, no para protegerte contra un adversario decidido.
