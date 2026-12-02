# ADR-008 · El descuento «a favor de una persona» tiene un tope

**Estado:** aceptada · **Capa:** motor (`src/engine/analyze.ts`, función `combineScore`)

## Contexto
Algunas señales restan puntos al puntaje de automatización porque son indicios de una persona: cabeceras de navegación iniciada por el usuario (`sec-fetch-user`) y una baliza de JavaScript sin marcas de automatización.

Al medir dos escenarios nuevos (`http-client-impersonating-browser` y `stealth-browser-crawl`, inspirados en herramientas de scraping que copian cabeceras y ocultan `navigator.webdriver`) apareció un fallo del diseño original: **esas dos señales cuestan una línea de código forjar**, pero restaban 30 puntos sin límite. Un navegador «sigiloso» que abría 40 páginas en pocos segundos acumulaba 55 puntos de comportamiento, perdía 30 por evidencia forjable y terminaba en 25: **«probable humano»**.

## Decisión
El descuento total no puede superar el **40 %** de la evidencia en contra (`HUMAN_DISCOUNT_CAP = 0.4`):

```
descuento = max(suma de pesos negativos, −0,4 × suma de pesos positivos)
puntaje   = clamp(suma de positivos + descuento, 0, 100)
```

- Con poca evidencia en contra, el descuento sigue protegiendo a las personas (p. ej. alguien que abre `llms.txt`: 25 − 15 = 15).
- Con mucha evidencia en contra, lo forjable ya no puede cancelarla (55 − 22 = 33, «sospechoso»).

## Consecuencias
- Cubierto por pruebas: tres de unidad sobre `combineScore` y el escenario `stealth-browser-crawl`. Se comprobó que quitar el tope las hace fallar.
- **No resuelve todo.** El escenario `http-client-impersonating-browser` (5 páginas, sin recursos) sigue en «probable humano»: es un límite documentado, no un descuido.
- El panel del laboratorio repite esta fórmula en el navegador para simular «¿y si esta capa no existiera?»; si cambia aquí, hay que cambiarla allá (`recompute` en `src/lab/ui.html`).

## Alternativas descartadas
- **Eliminar toda señal negativa:** castigaría a personas reales con poca evidencia (más falsos positivos).
- **Subir los pesos de comportamiento:** es un ajuste frágil, sin fundamento más que el caso medido.
