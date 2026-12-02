# ADR-006 · Privacidad por defecto y memoria acotada

**Estado:** aceptada · **Capa:** almacenamiento y registros

## Contexto
Detectar automatización exige recordar qué hizo cada visitante un rato, y alertar exige registrar. Las IP y el comportamiento pueden ser datos personales. Además, un sistema de detección también es un **blanco**: si guarda estado por visitante, alguien puede intentar agotar su memoria.

## Decisión
- Memoria de comportamiento **solo en RAM**, ventana de **2 minutos**, sin base de datos ni perfiles.
- **Topes duros**: máx. 5.000 IP, 300 eventos por IP, 2.000 canarios, 10.000 nonces; al exceder se expulsa lo más antiguo.
- Las **IP se enmascaran** en registros y alertas por defecto (`203.0.113.77 → 203.0.113.0`); el modo `full` es opt-in y es el único del laboratorio.
- No se usan huellas persistentes ni cookies.
- La alerta se entrega **sin bloquear** la respuesta (`void deliver`): un webhook lento no degrada el sitio; cada destino falla por separado.

## Por qué
- Minimiza datos y riesgo legal (ver `docs/INVESTIGACION.md` §8 sobre la Ley 21.719).
- Los límites convierten un posible DoS contra el detector en un costo acotado.

## Consecuencias
- Tras reiniciar, la memoria se pierde (aceptable: es evidencia de corto plazo).
- Detrás de NAT (oficinas, universidades) varias personas comparten IP: el comportamiento agregado puede parecer un cliente muy activo. Es un límite conocido del enfoque.
- No es asesoría legal: si es un sitio real, consultar a un abogado.
