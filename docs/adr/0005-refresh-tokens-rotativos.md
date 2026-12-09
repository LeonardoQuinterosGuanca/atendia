# 0005. Refresh tokens rotativos con detección de reuso

- **Estado:** aceptada
- **Fecha:** 2026-12-08 (etapa 1)

## Contexto

El panel necesita sesiones largas (que el dueño no tenga que loguearse cada 15 minutos) sin que un token robado sirva para siempre. El access token es un JWT de 15 minutos: no se puede revocar, así que su vida tiene que ser corta.

## Decisión

- **Access token** JWT de 15 minutos, guardado solo en memoria en el panel.
- **Refresh token** opaco que **rota en cada uso**: pedir un access token nuevo entrega también un refresh nuevo y marca el anterior como usado.
- Todos los refresh de una sesión forman una **familia**. Si aparece uno **ya usado**, es señal de que alguien tiene una copia: se revoca la familia entera y las dos partes tienen que volver a loguearse.
- En la base se guarda el **SHA-256** del token, nunca el token.
- Sacar a un empleado del equipo revoca todas sus sesiones.

## Alternativas descartadas

- **Solo un JWT largo (días).** No se puede revocar: un token filtrado sirve hasta que vence.
- **Sesión en cookie `httpOnly` del lado del servidor.** Más simple y más resistente a XSS, pero el widget y la API pública necesitan también un modelo de token, y quería practicar el flujo completo.
- **Refresh que no rota.** Si se filtra, nadie se entera.

## Consecuencias

- **A favor:** un token robado tiene una ventana corta y, si se usa, se detecta. Revocar es borrar filas. El store pasa la suite oficial de `@nestjs/authentication`, con las carreras de concurrencia.
- **En contra:** el refresh vive en `localStorage`, así que un XSS en el panel podría leerlo. Lo mitiga la CSP; pasarlo a cookie `httpOnly` es la mejora pendiente.
- **Detalle del cliente:** si varios pedidos reciben 401 a la vez, el panel hace un solo refresh y los demás lo esperan. Si no, el segundo usaría un token ya rotado y dispararía la detección de reuso contra el propio usuario.
