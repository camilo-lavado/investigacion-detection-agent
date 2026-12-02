# ADR-009 · Panel con estilo de cuaderno y menos carga cognitiva

**Estado:** aceptada · **Capa:** panel del laboratorio (`src/lab/ui.html`)

## Contexto
El panel era una «sala de control» oscura con mucha información a la vez: 20 escenarios, 8 capas con su texto, tablas y 7 secciones abiertas. Para un proyecto de aprendizaje eso compite con lo que se quiere enseñar. Además, se pidió adoptar el estilo visual «Hand-Drawn Sketch-Note» (designmd.app) adaptado al proyecto.

## Decisión
**Estilo.** Papel de cuaderno (`#F4F1EA` con renglones), tinta azul (`#0E2A5C`), lápiz rojo (`#D12828`) como único acento, resaltador (`#FFFFA5`) para lo importante, tipografía manuscrita (Patrick Hand, con alternativas del sistema) y JetBrains Mono para código. Sin negro puro, sin emojis (íconos SVG propios con trazo irregular), solo tema claro, bordes con un segundo trazo ladeado y sin tres columnas iguales.

**Carga cognitiva** (el orden importa más que la decoración):
1. **Ideas previas:** tres ideas en una línea antes de empezar (organizador previo).
2. **Ruta guiada de 4 casos** de lo simple a lo difícil: persona, robot honesto, impostor y el límite.
3. **Escenarios por nivel** (básico, engaños, límites); solo el nivel 1 está abierto.
4. **Adivinar antes de ejecutar** (activable): se elige entre 4 respuestas y luego se compara con el resultado; hay marcador de aciertos.
5. **Frase en lenguaje simple** por cada veredicto, antes del medidor numérico.
6. **Paso a paso** opcional: una capa por clic.
7. **Divulgación progresiva:** el texto de cada capa aparece solo al seleccionarla; umbrales, bitácora y las secciones de «Cómo funciona» están plegados.
8. **Glosario** al pasar el cursor (o con Tab) sobre cada término técnico, en su primera aparición por bloque.
9. Forma además de color en los veredictos (relleno, borde punteado, borde fino) para no depender solo del tono.

## Consecuencias
- Los identificadores y pestañas se mantienen; la prueba automatizada del panel (Chrome sin interfaz) ahora cubre la pregunta previa, el paso a paso y el desborde horizontal en móvil.
- La tipografía se carga desde Google Fonts; sin conexión se usa una manuscrita del sistema o una genérica. El panel sigue funcionando sin dependencias de ejecución.
- **No está medido con usuarios.** Las decisiones se apoyan en prácticas de diseño instruccional (divulgación progresiva, predecir antes de ver, ejemplos de simple a difícil), no en una prueba propia.
- La fórmula de puntaje del panel sigue duplicando la del motor (ver ADR-008).

## Alternativas descartadas
- **Mantener el tema oscuro y solo agregar ayudas:** contradice la guía de estilo elegida (solo claro).
- **Un tutorial en ventana emergente:** interrumpe; se prefirió una ruta visible y opcional.
