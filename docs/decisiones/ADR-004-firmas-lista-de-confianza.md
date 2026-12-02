# ADR-004 · Web Bot Auth con lista de confianza estática (sin descargar claves de URLs)

**Estado:** aceptada · **Capa:** identidad criptográfica (`src/crypto/webBotAuth.ts`)

## Contexto
Web Bot Auth (HTTP Message Signatures, RFC 9421 + borrador IETF) permite que un bot demuestre su identidad firmando peticiones. El borrador prevé que el verificador obtenga la clave pública del `Signature-Agent` desde un directorio bien conocido.

## Decisión
- Verificamos Ed25519 con claves de una **lista de agentes de confianza configurada por el dueño** (`TRUSTED_AGENTS_FILE`).
- **No descargamos directorios de claves desde URLs que vienen en la petición.**
- Defensas incluidas: la firma debe cubrir `@authority` (no se reutiliza en otro sitio) y `signature-agent`; ventana de tiempo corta (`created`/`expires`, máx. 1 h); **nonce** de un solo uso (anti-replay); el nonce se consume **solo después** de verificar la firma.

## Por qué
- Descargar la URL que declara el visitante es un **SSRF**: haría que *nuestro* servidor visite lo que un atacante elija.
- Una lista corta de agentes que *tú* decides confiar es más simple y más segura.

## Consecuencias
- Un agente nuevo debe agregarse a mano; a cambio no hay superficie de ataque nueva.
- Implementación **deliberadamente mínima** (una firma, Ed25519, componentes comunes) para poder leerla entera; no es una librería completa de RFC 9421.
- Extensión posible: resolver dinámico con lista de orígenes permitidos, límites de tamaño/tiempo y caché.
