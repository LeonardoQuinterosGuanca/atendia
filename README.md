# Atendía

Asistente con IA para negocios: cada negocio sube su información (precios, horarios, preguntas frecuentes) y pega un widget de chat en su web. El asistente responde a sus clientes **solo con esa información** y dice de dónde la sacó.

> 🚧 En construcción, por etapas. Ya están la **etapa 1** (API, autenticación, multi-tenant, tests, Docker y CI) y la **etapa 2** (documentos y RAG).

## Qué muestra este proyecto

| Tema | Cómo está resuelto |
| --- | --- |
| **RAG (búsqueda semántica + IA)** | El negocio sube PDFs, .txt o .md. Se extrae el texto por página, se parte en fragmentos que se solapan y cada uno se guarda con su **embedding** (Gemini) en PostgreSQL con **pgvector** e índice HNSW. Una pregunta busca los fragmentos más cercanos **de ese negocio** y Gemini responde solo con ellos, citando documento y página. Si no está, dice que no sabe sin inventar (y sin gastar una llamada al modelo). |
| **Cola de trabajos con Redis (BullMQ)** | Subir un documento responde 202 al instante; el procesamiento corre en segundo plano, con 3 reintentos y espera exponencial. Errores que no se arreglan reintentando (un PDF escaneado sin texto) se marcan como fallidos con el motivo. Sin Redis, la misma interfaz procesa en el mismo proceso. |
| **IA intercambiable y testeable** | Los servicios dependen de una clase abstracta `AiProvider`. En producción es Gemini; en tests, un modelo local determinista: los tests no usan red ni cuestan plata. El prompt trata el texto de los documentos como datos, no como instrucciones (defensa contra *prompt injection*). |
| **Backend con NestJS 12** | Módulos, inyección de dependencias, guards globales, pipes de validación, ESM. |
| **Autenticación con JWT** | Access token de 15 min + refresh token que **rota** en cada uso. Si reaparece uno ya usado (señal de robo), se revoca la sesión entera. Contraseñas con scrypt (parámetros de OWASP). |
| **Autorización por roles** | Políticas (`@nestjs/authorization`): dueño y empleado. Todo lo que no declara un permiso queda cerrado por defecto. |
| **Multi-tenant** | Cada negocio es un tenant. Todas las consultas filtran por `businessId`; pedir algo de otro negocio da 404, como si no existiera. |
| **PostgreSQL + Drizzle ORM** | Esquema en TypeScript, migraciones versionadas, transacciones. En desarrollo y tests usa **PGlite** (PostgreSQL dentro de Node), sin instalar nada. |
| **Seguridad (OWASP)** | Validación estricta de entrada (rechaza campos de más), Helmet, CORS, protección CSRF, límite de intentos de login, mensajes de error que no revelan qué emails existen. |
| **Tests** | Unitarios + e2e con Vitest y Supertest sobre la app completa. Incluye la suite oficial que verifica el store de tokens, con las carreras de concurrencia. |
| **Docker** | Imagen multi-etapa que corre sin privilegios, con healthcheck. `docker compose up` levanta API + PostgreSQL (pgvector) + Redis. |
| **CI/CD** | GitHub Actions: lint, formato, tipos, tests (contra PGlite **y** contra PostgreSQL + Redis reales, pasando por BullMQ), build y una prueba de punta a punta con Docker Compose: registro, subir un documento, esperar que se procese y preguntar. |
| **Documentación de la API** | Swagger/OpenAPI generado del código, en `/docs`, con tema propio. |
| **Landing animada** | En `/`: demo del asistente buscando en los documentos y respondiendo con fuente, flujo RAG animado en SVG, estado de la API en vivo. HTML, CSS y JS sin frameworks, con CSP estricta y respeto por `prefers-reduced-motion`. |

## Arquitectura

```
apps/
  api/                  NestJS
    src/
      auth/             registro, login, refresh tokens (store en PostgreSQL)
      members/          equipo del negocio, política de permisos, /me
      documents/        subida, extracción de texto, fragmentos, cola y RAG (/ask)
      ai/               AiProvider: Gemini o el modelo local de prueba
      users/            acceso a datos de negocios y usuarios
      database/         esquema de Drizzle y conexión (PostgreSQL o PGlite)
      config/           variables de entorno validadas con Zod
      health/           /health para Docker y el hosting
    public/             landing (HTML, CSS y JS sin frameworks)
    test/               tests e2e
    drizzle/            migraciones SQL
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

### Opción 2: con Docker

```bash
docker compose up --build
```

Levanta PostgreSQL, Redis y la API ya compilada, en el mismo puerto. Para usar Gemini: `GEMINI_API_KEY=tu-clave docker compose up --build`.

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
| `GET` | `/health` | público | Estado de la API y de la base. |

## Próximas etapas

3. **Widget y panel:** chat embebible con un `<script>` y respuestas en streaming; panel en Next.js para el negocio.
4. **Deploy** y estadísticas.

## Autor

Máximo Leonardo Quinteros Guanca · [GitHub](https://github.com/LeonardoQuinterosGuanca) · [Portfolio](https://leonardoquinterosguanca.github.io/portfolio/)
