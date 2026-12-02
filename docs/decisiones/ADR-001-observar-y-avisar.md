# ADR-001 · Observar y avisar primero; bloquear solo como opción

**Estado:** aceptada · **Capa:** política de respuesta

## Contexto
La pregunta original es *avisar* al dueño cuando un agente visita su sitio. Pero detectar agentes es probabilístico: cualquier regla que bloquee tiene falsos positivos (una persona tras una VPN, un lector de accesibilidad, un SEO legítimo) y cualquier señal se puede evadir.

## Decisión
- Por defecto el sistema **observa, registra y alerta**. No bloquea.
- Existe **una sola** acción de bloqueo, apagada por defecto (`BLOCK_SPOOFED=1`): responder 403 a **suplantaciones confirmadas** (el visitante dice ser GPTBot y la IP prueba que no lo es). Es el único caso donde la evidencia es casi concluyente.
- Al visitante **no se le revela** su veredicto ni su puntaje; solo recibe un aviso genérico cuando hay un agente o automatización probable.

## Por qué
- Un falso positivo bloqueando cuesta más que un falso negativo observando.
- Revelar cómo se detecta enseña a evadir. (Cloudflare documenta que bloquear abiertamente alerta al scraper y empieza una carrera armamentista.)
- Respuesta **graduada**: info → aviso → alto → bloqueo solo con identidad desmentida.

## Consecuencias
- El dueño decide con información; el sistema no "castiga" por su cuenta.
- Quien quiera una política más dura puede construirla sobre el mismo `Assessment` sin tocar las señales.

## Alternativas descartadas
- *Bloquear todo lo sospechoso*: demasiados falsos positivos.
- *Tarpit/laberinto de contenido falso* (estilo AI Labyrinth): potente pero requiere generar contenido y asumir riesgos de SEO; se deja como extensión.
