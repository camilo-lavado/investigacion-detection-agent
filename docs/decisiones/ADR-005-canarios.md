# ADR-005 · Canarios con HMAC y dos superficies

**Estado:** aceptada · **Capa:** honeypots (`src/store/canary.ts`)

## Contexto
Hay que atrapar a quien **lee** el contenido (no solo a quien pide un archivo) y a quien ignora las reglas, incluso si no se identifica.

## Decisión
- URL canario: `/__vigia/c/<superficie>/<nonce>.<mac>` con `mac = HMAC-SHA256(secreto, superficie + nonce)` truncado.
- Dos superficies:
  - **`llms`**: enlace listado como "Índice extendido" dentro de `/llms.txt`. Visitarlo prueba que el agente *leyó* el archivo y siguió el enlace.
  - **`hidden`**: enlace invisible en el HTML (fuera de pantalla, `tabindex=-1`, `aria-hidden`) y `Disallow` en `robots.txt`. Visitarlo prueba que ignoró `robots.txt` o lee HTML sin renderizar.
- Se registra **a quién** se entregó cada nonce: si otra IP lo pide, el contenido fue **retransmitido**.
- Siempre se responde 200 (no se revela cuál canario "funcionó").

## Por qué
- El MAC impide **fabricar** canarios: nadie puede inundarnos de falsas alarmas adivinando rutas.
- El nonce por entrega da atribución; por eso las páginas se sirven con `no-store` (si un CDN las cachea, todos compartirían nonce).
- El enlace oculto es accesible: no estorba a lectores de pantalla ni al teclado.

## Consecuencias / límites
- Solo atrapa a quien **sigue** enlaces. Los bots modernos ya buscan trampas.
- El canario de `llms.txt` "ensucia" el archivo y un agente de buena fe podría seguirlo: por eso su severidad es **aviso**, y la del `hidden` es **alta**.
