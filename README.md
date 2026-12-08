# Atendía

Asistente con IA para negocios: cada negocio sube su información (precios, horarios, preguntas frecuentes) y pega un widget de chat en su web. El asistente responde a sus clientes **solo con esa información** y dice de dónde la sacó.

> 🚧 En construcción, por etapas. Esta es la **etapa 1: la base** (API, autenticación, multi-tenant, tests, Docker y CI).

## Qué muestra este proyecto

| Tema | Cómo está resuelto |
| --- | --- |
| **Backend con NestJS 12** | Módulos, inyección de dependencias, guards globales, pipes de validación, ESM. |
| **Autenticación con JWT** | Access token de 15 min + refresh token que **rota** en cada uso. Si reaparece uno ya usado (señal de robo), se revoca la sesión entera. Contraseñas con scrypt (parámetros de OWASP). |
| **Autorización por roles** | Políticas (`@nestjs/authorization`): dueño y empleado. Todo lo que no declara un permiso queda cerrado por defecto. |
| **Multi-tenant** | Cada negocio es un tenant. Todas las consultas filtran por `businessId`; pedir algo de otro negocio da 404, como si no existiera. |
| **PostgreSQL + Drizzle ORM** | Esquema en TypeScript, migraciones versionadas, transacciones. En desarrollo y tests usa **PGlite** (PostgreSQL dentro de Node), sin instalar nada. |
| **Seguridad (OWASP)** | Validación estricta de entrada (rechaza campos de más), Helmet, CORS, protección CSRF, límite de intentos de login, mensajes de error que no revelan qué emails existen. |
| **Tests** | Unitarios + e2e con Vitest y Supertest sobre la app completa. Incluye la suite oficial que verifica el store de tokens, con las carreras de concurrencia. |
| **Docker** | Imagen multi-etapa que corre sin privilegios, con healthcheck. `docker compose up` levanta API + PostgreSQL. |
| **CI/CD** | GitHub Actions: lint, formato, tipos, tests (contra PGlite **y** contra PostgreSQL real), build y prueba de la imagen con Docker Compose. |
| **Documentación de la API** | Swagger/OpenAPI generado del código, en `/docs`, con tema propio. |
| **Landing animada** | En `/`: demo del asistente buscando en los documentos y respondiendo con fuente, flujo RAG animado en SVG, estado de la API en vivo. HTML, CSS y JS sin frameworks, con CSP estricta y respeto por `prefers-reduced-motion`. |

## Arquitectura

```
apps/
  api/                  NestJS
    src/
      auth/             registro, login, refresh tokens (store en PostgreSQL)
      members/          equipo del negocio, política de permisos, /me
      users/            acceso a datos de negocios y usuarios
      database/         esquema de Drizzle y conexión (PostgreSQL o PGlite)
      config/           variables de entorno validadas con Zod
      health/           /health para Docker y el hosting
    public/             landing (HTML, CSS y JS sin frameworks)
    test/               tests e2e
    drizzle/            migraciones SQL
docker-compose.yml      API + PostgreSQL con pgvector
.github/workflows/      CI
```

## Cómo correrlo

### Opción 1: sin Docker (Node 22 o más)

```bash
cd apps/api
npm install
cp .env.example .env     # y completá JWT_SECRET (hay un comando en el archivo)
npm run start:dev
```

La landing queda en http://localhost:3000 y la documentación de la API en http://localhost:3000/docs. Los datos se guardan en `apps/api/.data/pglite`.

### Opción 2: con Docker

```bash
docker compose up --build
```

Levanta PostgreSQL y la API ya compilada, en el mismo puerto.

### Tests

```bash
cd apps/api
npm test            # unitarios
npm run test:e2e    # e2e: levantan la app entera sobre una base en memoria
npm run lint
```

## Endpoints (etapa 1)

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
| `GET` | `/health` | público | Estado de la API y de la base. |

## Próximas etapas

2. **Documentos y búsqueda semántica (RAG):** subir PDFs; una cola con Redis (BullMQ) los procesa en segundo plano y genera embeddings; pgvector busca lo relevante y Gemini responde citando la fuente.
3. **Widget y panel:** chat embebible con un `<script>` y respuestas en streaming; panel en Next.js para el negocio.
4. **Deploy** y estadísticas.

## Autor

Máximo Leonardo Quinteros Guanca · [GitHub](https://github.com/LeonardoQuinterosGuanca) · [Portfolio](https://leonardoquinterosguanca.github.io/portfolio/)
