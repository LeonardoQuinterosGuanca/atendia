# 0002. Cola BullMQ para procesar documentos, con alternativa en proceso

- **Estado:** aceptada
- **Fecha:** 2026-12-08 (etapa 2)

## Contexto

Procesar un documento es lento y puede fallar: extraer el texto de un PDF, partirlo y pedir los embeddings a Gemini (que tiene límites de uso y a veces responde 503). Hacerlo dentro del pedido HTTP de subida haría esperar al usuario decenas de segundos y perdería el trabajo si la API se reinicia o el pedido se corta.

## Decisión

`POST /documents` guarda el archivo, responde **202** y encola el trabajo. Una abstracción `DocumentQueue` tiene dos implementaciones:

- **`BullDocumentQueue`** (si hay `REDIS_URL`): BullMQ sobre Redis, 3 intentos con espera exponencial (2 s, 4 s), concurrencia 2. Los errores que no se arreglan reintentando (un PDF escaneado sin texto) se marcan como fallidos con el motivo en el primer intento.
- **`InlineDocumentQueue`** (sin Redis): procesa en el mismo proceso apenas termina el pedido. Al apagar espera los trabajos en curso.

El panel consulta el estado (`pending`, `processing`, `ready`, `failed`) y lo muestra en vivo.

## Alternativas descartadas

- **Procesar dentro del pedido.** Simple, pero lento para el usuario y frágil ante reinicios.
- **Solo BullMQ.** Obliga a levantar Redis para correr la app o los tests, y el plan gratis de Render no incluye Redis.
- **Cola en PostgreSQL (pg-boss o `SELECT ... FOR UPDATE SKIP LOCKED`).** Evitaría Redis, pero BullMQ es lo que más se usa en el ecosistema Node y quería mostrar una cola real.

## Consecuencias

- **A favor:** la subida es instantánea. Con Redis, los trabajos sobreviven reinicios, se reintentan solos y el worker podría moverse a otra máquina sin tocar el resto. El CI corre los tests contra PGlite **y** contra PostgreSQL + Redis reales.
- **En contra:** hay dos implementaciones que mantener con el mismo comportamiento visible.
- **Hoy, en producción:** Render corre **sin Redis**, con la cola en proceso. Si la instancia se duerme o se reinicia a mitad de un documento, queda en `processing`. Agregar Redis (Upstash, Render Key Value) solo pide definir `REDIS_URL`.
