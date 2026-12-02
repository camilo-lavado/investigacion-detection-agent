# ADR-002 · Evidencia por capas con dos conclusiones separadas

**Estado:** aceptada · **Capa:** motor (`src/engine`)

## Contexto
No existe una prueba única de "esto es un agente de IA". Cada indicio es débil o evadible por separado: User-Agent (se copia), IP (bots sigilosos), cabeceras (se copian), comportamiento (se imita), JavaScript (modo *stealth*).

## Decisión
1. Cada indicio es una **señal** independiente: devuelve `fired`, `weight`, `evidence`, `why` y `limits`.
2. El motor produce **dos conclusiones separadas**:
   - **Identidad**: `cryptographic > network > claimed`, o `spoofed` si la comprobación falló.
   - **Puntaje 0–100** de automatización (suma de pesos, acotada).
3. El **veredicto** sale de ambas: la identidad comprobada manda; si no hay identidad, decide el puntaje (umbrales 30 y 60).
4. "Probable humano" significa *"no encontramos indicios"*, no *"es humano"*.

## Por qué
- Separar identidad y puntaje evita el error clásico: confiar en el User-Agent.
- Señales aditivas con pesos: una señal débil **nunca condena sola**, y agregar/quitar señales no cambia el resto del motor.
- Que cada señal se explique (qué vio / por qué importa / cómo se evade) hace el sistema **auditable y didáctico**.

## Consecuencias
- Los pesos y umbrales son **juicio de diseño**: se pueden calibrar (ver ejercicio en la guía de estudio) y los tests de escenarios avisan si un cambio rompe una historia.
- Falsos negativos inevitables (escenario `real-browser-agent`): se muestran en el panel en vez de ocultarse.

## Alternativas descartadas
- *Clasificador de aprendizaje automático*: requiere datos etiquetados que no tenemos y es una caja negra, mala para aprender.
- *Reglas "si A entonces bloquear"*: frágiles y no explican nada.
