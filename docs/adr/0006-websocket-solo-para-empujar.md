# 0006. Conversaciones en vivo: WebSocket solo para empujar, acciones por REST

- **Estado:** aceptada
- **Fecha:** 2026-12-09

## Contexto

Cuando el asistente no sabe algo, el visitante tiene que poder hablar con una persona del negocio sin salir del widget, y esa persona tiene que enterarse al instante y responder desde el panel. Hace falta tiempo real en los dos sentidos: el panel ve llegar conversaciones y mensajes, y el visitante ve llegar la respuesta de la persona sin recargar.

## Decisión

- **WebSocket solo para empujar eventos** (`/ws`, con `ws` y el `WsAdapter` de Nest, en el mismo servidor y puerto que la API). Todo lo que cambia algo (mandar un mensaje, pedir una persona, tomar, devolver, cerrar) va por **REST**: así reusa la validación, los guards, los roles, el límite de pedidos y el CSRF que ya existen, y se testea con Supertest.
- **Autenticación con ticket de un solo uso.** El navegador no puede mandar headers al abrir un WebSocket y poner el JWT en la URL lo deja en logs. Se pide un ticket por REST (el panel con su sesión, el visitante con el token de su conversación), dura 30 segundos y sirve una vez. Un ticket inválido o usado cierra con el código `4401`.
- **El visitante tiene un token por conversación** (aleatorio, se guarda solo su SHA-256), que el widget guarda en `localStorage` y manda en `X-Visitor-Token`. Con eso recupera el historial al recargar y nadie más puede leer su conversación.
- **Estados `bot → waiting → human → closed`** con transiciones condicionales en la base (`UPDATE ... WHERE status IN (...)`): si dos personas aprietan "Tomar" a la vez, una gana y la otra recibe 409 con el nombre de quien la tiene.
- **Los eventos se aplican directo al caché de SWR** en el panel: la bandeja, el contador del menú y el título de la pestaña se actualizan solos sin repartir eventos a mano. Al reconectar se recarga todo, por si algo pasó mientras estaba cortado.

## Alternativas descartadas

- **Socket.IO.** Trae reconexión y salas, pero suma un protocolo propio y un cliente de ~40 KB que el widget (sin dependencias) tendría que cargar en cada web. La reconexión con espera creciente son diez líneas.
- **Server-Sent Events para todo.** Ya se usan para el streaming de respuestas, pero son una conexión HTTP abierta por pestaña y no sirven para que el panel reciba eventos de muchas conversaciones con un solo canal liviano.
- **Polling cada N segundos.** Simple, pero o se siente lento o multiplica los pedidos al plan gratis.
- **Mandar los mensajes por el WebSocket.** Habría que reimplementar validación, permisos y límites dentro del gateway, y testear un protocolo propio.

## Consecuencias

- **A favor:** un solo modelo de permisos (el de REST), el WebSocket no puede cambiar nada aunque lo abran a mano, y los tests e2e usan un cliente `ws` real contra la app levantada.
- **En contra, y es la principal:** las suscripciones y los tickets viven **en memoria de una instancia**. Con dos instancias detrás de un balanceador, un evento publicado en una no llega a los sockets de la otra. Hoy hay una sola (Render, plan gratis); para escalar, `RealtimeHub` pasaría a publicar por **Redis pub/sub** (Redis ya está para BullMQ) y los tickets a Redis con TTL. La interfaz del hub no cambia.
- **Render corta conexiones inactivas:** el servidor manda un ping cada 25 segundos y los clientes se reconectan solos.
