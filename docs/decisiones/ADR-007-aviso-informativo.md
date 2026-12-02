# ADR-007 · El aviso al agente informa; no manipula

**Estado:** aceptada · **Capa:** contenido (`src/web/site.ts`)

## Contexto
La idea de partida del trabajo era poner un aviso de que "se alertará al dueño". Los agentes leen `llms.txt`, así que técnicamente se podría escribir ahí cualquier texto, incluso instrucciones dirigidas al modelo (*prompt injection*).

## Decisión
- El aviso es **texto informativo y neutral**: el sitio registra accesos automatizados y avisa a su responsable; se pide al agente identificarse y respetar `robots.txt`.
- Se declara explícitamente que **no contiene instrucciones** para el agente.
- Se complementa con la preferencia `Content-Usage: train-ai=n` (borrador IETF aipref) y una cabecera genérica `X-Vigia-Notice` solo cuando hay un agente/automatización probable.

## Por qué
- Inyectar instrucciones en contenido que lee un modelo es manipulación y puede dañar a terceros (su usuario). No es un mecanismo legítimo de protección.
- Un aviso honesto sirve de **disuasión y constancia** (se avisó), que es lo que un aviso puede dar.

## Consecuencias
- **No es vinculante** ni una barrera técnica: un agente puede ignorarlo. La protección real viene de detectar, alertar y, si hace falta, tomar acciones fuera del código (bloqueo en el CDN, términos de uso, vías legales).
