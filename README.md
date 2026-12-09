# Atendía

Asistente con IA para negocios: cada negocio sube su información (precios, horarios, preguntas frecuentes) y pega un widget de chat en su web. El asistente responde a sus clientes **solo con esa información** y dice de dónde la sacó.

**En vivo:** https://atendia-domj.onrender.com · [panel](https://atendia-domj.onrender.com/panel/registro/) · [API](https://atendia-domj.onrender.com/docs) (plan gratis: si estuvo un rato sin visitas, la primera carga tarda unos segundos).

Hecho en cuatro etapas: API con autenticación y multi-tenant; documentos y RAG; widget embebible y panel en Next.js; deploy y estadísticas.

## Qué muestra este proyecto

| Tema | Cómo está resuelto |
| --- | --- |
| **RAG (búsqueda semántica + IA)** | El negocio sube PDFs, .txt o .md. Se extrae el texto por página, se parte en fragmentos que se solapan y cada uno se guarda con su **embedding** (Gemini) en PostgreSQL con **pgvector** e índice HNSW. Una pregunta busca los fragmentos más cercanos **de ese negocio** y Gemini responde solo con ellos, citando documento y página. Si no está, dice que no sabe sin inventar (y sin gastar una llamada al modelo). |
| **Cola de trabajos con Redis (BullMQ)** | Subir un documento responde 202 al instante; el procesamiento corre en segundo plano, con 3 reintentos y espera exponencial. Errores que no se arreglan reintentando (un PDF escaneado sin texto) se marcan como fallidos con el motivo. Sin Redis, la misma interfaz procesa en el mismo proceso. |
| **IA intercambiable y testeable** | Los servicios dependen de una clase abstracta `AiProvider`. En producción es Gemini; en tests, un modelo local determinista: los tests no usan red ni cuestan plata. El prompt trata el texto de los documentos como datos, no como instrucciones (defensa contra *prompt injection*). |
| **Widget embebible** | `<script src=".../widget.js" data-key="..." defer>` y aparece el chat en cualquier web. JavaScript sin dependencias, dentro de un **Shadow DOM** (los estilos de la web no lo rompen). La respuesta llega en **streaming** (Server-Sent Events) y muestra de qué documento salió. La clave es pública y solo sirve para preguntar; CORS y CSRF se abren **solo** para esas rutas, con su propio límite por IP. |
| **Atención humana en vivo (WebSocket)** | Si el asistente no sabe, el visitante aprieta "Hablar con una persona" y el panel la ve llegar al instante (con contador en el menú y en la pestaña). Alguien del equipo la toma, responde y el visitante lo ve sin recargar; mientras tanto el asistente no contesta. El WebSocket solo **empuja** eventos y se abre con un ticket de un solo uso; todas las acciones van por REST. Si dos personas la toman a la vez, una gana (transición condicional en la base). Al recargar la web, el visitante recupera la conversación. [Por qué así](docs/adr/0006-websocket-solo-para-empujar.md). |
| **Plan Pro con Mercado Pago** | Gratis (100 respuestas por mes, 5 documentos) y Pro con **suscripción mensual de Mercado Pago**. Los límites se controlan antes de llamar a la IA (402 si se pasó; al visitante del widget no se le habla de planes). El webhook solo avisa "algo cambió": la API **le pregunta el estado a Mercado Pago** y verifica la firma HMAC, así un aviso falso no puede regalar Pro. Al volver del pago el panel sincroniza sin esperar al webhook. Si cancela, sigue Pro hasta lo que pagó. Sin credenciales, desarrollo y tests usan un cobro simulado. [Por qué así](docs/adr/0007-cobros-con-mercado-pago.md). |
| **Streaming con citas** | El modelo cita con `[1]`, `[2]` mientras escribe. Un parser incremental saca esas marcas del texto (aunque lleguen partidas entre dos pedazos) y las convierte en fuentes al final. |
| **Panel en Next.js 16** | Login y registro, documentos con arrastrar y soltar y estado en vivo, chat de prueba en streaming, configuración del widget con vista previa, equipo, y las preguntas que quedaron **sin respuesta** (lo que le falta cargar al negocio). React 19, Tailwind 4, SWR. |
| **Backend con NestJS 12** | Módulos, inyección de dependencias, guards globales, pipes de validación, ESM. |
| **Autenticación con JWT** | Access token de 15 min + refresh token que **rota** en cada uso. Si reaparece uno ya usado (señal de robo), se revoca la sesión entera. Contraseñas con scrypt (parámetros de OWASP). |
| **Autorización por roles** | Políticas (`@nestjs/authorization`): dueño y empleado. Todo lo que no declara un permiso queda cerrado por defecto. |
| **Multi-tenant** | Cada negocio es un tenant. Todas las consultas filtran por `businessId`; pedir algo de otro negocio da 404, como si no existiera. |
| **PostgreSQL + Drizzle ORM** | Esquema en TypeScript, migraciones versionadas, transacciones. En desarrollo y tests usa **PGlite** (PostgreSQL dentro de Node), sin instalar nada. |
| **Seguridad (OWASP)** | Validación estricta de entrada (rechaza campos de más), Helmet, CORS, protección CSRF, límite de intentos de login, mensajes de error que no revelan qué emails existen. |
| **Observabilidad** | Las preguntas que fallan (cuota de la IA agotada, errores) se guardan aparte y el panel muestra un aviso con el motivo, sin mezclarlas con las que no tenían respuesta. Errores 5xx y fallas a **Sentry** (opcional, con `SENTRY_DSN`), sin mandar cuerpos, headers ni datos de los visitantes. `/health` dice qué commit corre, y después de cada deploy un workflow espera ese commit y le hace una pregunta real al asistente: si no responde, falla y GitHub avisa. Nació de un [incidente real](docs/postmortems/2026-12-08-asistente-sin-respuestas.md). |
| **Tests** | Unitarios + e2e con Vitest y Supertest sobre la app completa. Incluye la suite oficial que verifica el store de tokens, con las carreras de concurrencia. |
| **Estadísticas por negocio** | Preguntas por día (en la zona horaria del negocio), por canal (widget, panel, API), porcentaje respondido y las preguntas sin respuesta que más se repiten, agrupadas aunque estén escritas distinto. Gráfico propio con tooltip, vista de tabla y colores validados para daltonismo. |
| **Docker** | Imagen multi-etapa que corre sin privilegios, con healthcheck: compila el panel y la API y deja solo lo necesario. `docker compose up` levanta todo + PostgreSQL (pgvector) + Redis. |
| **Deploy** | Un solo servicio en Render (plan gratis) desde `render.yaml`, con PostgreSQL + pgvector en Neon. El panel se exporta como archivos estáticos y lo sirve la misma API en `/panel`: un dominio, sin CORS. Migraciones automáticas al arrancar. |
| **CI/CD** | GitHub Actions: lint, formato, tipos, tests (contra PGlite **y** contra PostgreSQL + Redis reales, pasando por BullMQ), build y una prueba de punta a punta con Docker Compose: registro, subir un documento, esperar que se procese y preguntar. |
| **Documentación de la API** | Swagger/OpenAPI generado del código, en `/docs`, con tema propio. |
| **Sesión del panel** | Access token solo en memoria; refresh token rotativo en `localStorage`, renovado automáticamente ante un 401 (con un solo refresh a la vez aunque fallen varios pedidos juntos). |
| **Landing animada** | En `/`: demo del asistente buscando en los documentos y respondiendo con fuente, flujo RAG animado en SVG, estado de la API en vivo. HTML, CSS y JS sin frameworks, con CSP estricta y respeto por `prefers-reduced-motion`. |

## Decisiones e incidentes

- [Decisiones de arquitectura (ADR)](docs/adr/README.md): por qué pgvector y no una base vectorial aparte, por qué BullMQ con alternativa en proceso, el proveedor de IA intercambiable, el panel estático servido por la API y los refresh tokens rotativos, el WebSocket solo para empujar eventos y los cobros con Mercado Pago. Cada una con lo que se descartó y lo que cuesta.
- [Postmortem del 8/12/2026](docs/postmortems/2026-12-08-asistente-sin-respuestas.md): un arreglo de latencia dejó al asistente sin responder durante unas 4 horas. Causa, por qué el CI no lo atrapó y qué se cambió.

## Arquitectura

```
apps/
  api/                  NestJS
    src/
      auth/             registro, login, refresh tokens (store en PostgreSQL)
      members/          equipo del negocio, política de permisos, /me
      documents/        subida, extracción de texto, fragmentos, cola y RAG (/ask)
      ai/               AiProvider: Gemini o el modelo local de prueba
      widget/           configuración del widget y rutas públicas (/public/widget/:key)
      users/            acceso a datos de negocios y usuarios
      database/         esquema de Drizzle y conexión (PostgreSQL o PGlite)
      config/           variables de entorno validadas con Zod
      health/           /health para Docker y el hosting
    public/             landing, widget.js y una web de ejemplo (demo.html)
    test/               tests e2e
    drizzle/            migraciones SQL
  web/                  panel en Next.js 16 (App Router, Tailwind, SWR)
    src/app/(auth)/     ingresar y registro
    src/app/(panel)/    inicio, documentos, probar, widget, equipo
    src/lib/api.ts      cliente de la API: sesión, refresh y streaming
docs/                   decisiones de arquitectura (ADR) y postmortems
docker-compose.yml      API + PostgreSQL con pgvector + Redis
.github/workflows/      CI
```

## Cómo correrlo

### Opción 1: sin Docker (Node 22 o más)

```bash
cd apps/api
npm install
cp .env.example .env     # completá JWT_SECRET y, si querés IA real, GEMINI_API_KEY
npm run start:dev
```

La landing queda en http://localhost:3000 y la documentación de la API en http://localhost:3000/docs. Los datos se guardan en `apps/api/.data/pglite`. Sin `GEMINI_API_KEY` funciona igual, con un modelo local que solo encuentra coincidencias de palabras; sin `REDIS_URL`, los documentos se procesan en el mismo proceso.

Para el panel, en otra terminal:

```bash
cd apps/web
npm install
npm run dev              # http://localhost:3001/panel
```

Creá una cuenta, subí un documento, probalo en "Probar asistente" y en "Widget" abrí la web de ejemplo para ver el chat embebido.

### Opción 2: con Docker

```bash
docker compose up --build
```

Levanta PostgreSQL, Redis y la imagen de producción: landing en http://localhost:3000, panel en http://localhost:3000/panel y documentación en /docs. Para usar Gemini: `GEMINI_API_KEY=tu-clave docker compose up --build`.

### Tests

```bash
cd apps/api
npm test            # unitarios
npm run test:e2e    # e2e: levantan la app entera sobre una base en memoria
npm run lint
```

## Endpoints

| Método | Ruta | Quién | Qué hace |
| --- | --- | --- | --- |
| `POST` | `/auth/sign-up` | público | Crea el negocio y la cuenta del dueño. Devuelve tokens. |
| `POST` | `/auth/token` | público | Email y contraseña → access + refresh token. |
| `POST` | `/auth/token/refresh` | público | Refresh token → par nuevo (el anterior deja de servir). |
| `POST` | `/auth/token/revoke` | público | Cierra la sesión. |
| `GET` | `/me` | con sesión | Usuario y negocio actuales. |
| `GET` | `/members` | con sesión | Equipo del negocio. |
| `POST` | `/members` | dueño | Suma un empleado. |
| `DELETE` | `/members/:id` | dueño | Saca a alguien (y corta sus sesiones). |
| `POST` | `/documents` | dueño | Sube un PDF, .txt o .md (multipart, campo `file`). Responde 202 y lo procesa en la cola. |
| `GET` | `/documents` | con sesión | Documentos del negocio con su estado: `pending`, `processing`, `ready` o `failed`. |
| `GET` | `/documents/:id` | con sesión | Un documento (para esperar a que esté `ready`). |
| `DELETE` | `/documents/:id` | dueño | Lo borra con sus fragmentos; el asistente deja de usarlo. |
| `POST` | `/ask` | con sesión | `{ "question": "..." }` → `{ found, answer, sources: [{ documentName, page, excerpt, score }] }`. |
| `POST` | `/ask/stream` | con sesión | Igual que `/ask`, en streaming (Server-Sent Events: `delta` y al final `done` con las fuentes). |
| `GET` | `/questions` | con sesión | Preguntas recibidas; `?found=false` para las que quedaron sin respuesta. |
| `GET` | `/questions/stats` | con sesión | Total, respondidas y sin respuesta. |
| `GET` | `/stats` | con sesión | Reporte de 7, 30 o 90 días: por día, por canal y las preguntas sin respuesta que más se repiten. `?days=30&tzOffset=-180`. |
| `GET` | `/widget/settings` | con sesión | Clave, saludo y color del widget. |
| `PATCH` | `/widget/settings` | dueño | Cambia saludo y color. |
| `POST` | `/widget/settings/rotate-key` | dueño | Clave nueva; la anterior deja de funcionar. |
| `GET` | `/public/widget/:key` | público (CORS abierto) | Nombre, saludo y color, para dibujar el chat. |
| `POST` | `/public/widget/:key/ask` | público (CORS abierto) | Pregunta de un visitante, en streaming. Límite propio por IP. |
| `POST` | `/public/widget/:key/conversations` | público | Empieza una conversación. Devuelve `id` y un `token` del visitante (va en `X-Visitor-Token`). |
| `GET` | `/public/widget/:key/conversations/:id` | visitante | Estado, quién atiende y los mensajes (para recuperarla al recargar). |
| `POST` | `/public/widget/:key/conversations/:id/messages` | visitante | Si atiende el asistente, responde en streaming; si atiende una persona, 202. |
| `POST` | `/public/widget/:key/conversations/:id/handoff` | visitante | Pide hablar con una persona. |
| `POST` | `/public/widget/:key/conversations/:id/ticket` | visitante | Ticket para abrir el WebSocket. |
| `POST` | `/realtime/ticket` | con sesión | Ticket de un solo uso (30 s) para abrir `/ws?ticket=...`. |
| `GET` | `/conversations` | con sesión | Conversaciones abiertas, primero las que esperan a una persona. |
| `GET` | `/conversations/:id` | con sesión | Una conversación con sus mensajes. |
| `POST` | `/conversations/:id/take` | con sesión | La toma (409 si ya la tiene otra persona). |
| `POST` | `/conversations/:id/messages` | con sesión | Responde (y la toma si nadie la tenía). |
| `POST` | `/conversations/:id/release` | con sesión | Se la devuelve al asistente. |
| `POST` | `/conversations/:id/close` | con sesión | La cierra. |
| `GET` | `/billing` | con sesión | Plan, uso del mes, límites y precio de Pro. |
| `POST` | `/billing/subscribe` | dueño | `{ "email" }` (de su cuenta de Mercado Pago) → `{ checkoutUrl }` para pagar. |
| `POST` | `/billing/sync` | dueño | Pregunta el estado real a Mercado Pago (al volver del pago). |
| `POST` | `/billing/cancel` | dueño | Cancela; sigue Pro hasta lo que pagó. |
| `POST` | `/billing/webhooks/mercadopago` | Mercado Pago | Aviso de cambios en la suscripción (firma verificada). |
| `GET` | `/health` | público | Estado de la API y de la base, y el commit que está corriendo. |

## Deploy

Todo corre en un solo servicio: la imagen del `Dockerfile` (desde la raíz) trae la API, la landing y el panel.

1. En [Neon](https://neon.tech) creá una base (PostgreSQL con pgvector, gratis) y copiá la cadena de conexión.
2. En [Render](https://render.com): **New → Blueprint** y elegí este repo. Lee `render.yaml`, genera `JWT_SECRET` y te pide `DATABASE_URL` (la de Neon) y `GEMINI_API_KEY` (opcional).
3. Al arrancar, la API aplica las migraciones sola. `/health` dice si la base responde.

El plan gratis de Render se duerme tras 15 minutos sin visitas: el primer pedido después tarda unos segundos.

## Autor

Máximo Leonardo Quinteros Guanca · [GitHub](https://github.com/LeonardoQuinterosGuanca) · [Portfolio](https://leonardoquinterosguanca.github.io/portfolio/)
