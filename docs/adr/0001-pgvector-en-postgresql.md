# 0001. Embeddings en PostgreSQL con pgvector

- **Estado:** aceptada
- **Fecha:** 2026-12-08 (etapa 2)

## Contexto

El asistente responde con RAG: cada documento se parte en fragmentos, cada fragmento tiene un embedding de 768 dimensiones y una pregunta busca los fragmentos más cercanos **de ese negocio**. Ya había PostgreSQL para negocios, usuarios y documentos.

Los números esperables son chicos: un negocio sube unas decenas de documentos, o sea cientos o pocos miles de fragmentos. Con muchos negocios, decenas o cientos de miles de filas.

## Decisión

Guardar los embeddings en la misma base, en una columna `vector(768)` con la extensión **pgvector** e índice **HNSW** por distancia coseno. La búsqueda es una consulta SQL que filtra por `business_id` y ordena por distancia.

## Alternativas descartadas

- **Base vectorial aparte (Pinecone, Qdrant, Weaviate).** Es otro servicio que pagar, desplegar y mantener sincronizado. Al borrar un documento habría que borrar en dos lugares sin transacción entre ellos, y el filtro por negocio (que es la seguridad multi-tenant) quedaría repartido entre dos sistemas.
- **Buscar en memoria (cargar los vectores y comparar en Node).** Alcanza para una demo, pero no escala más allá de un proceso y se pierde al reiniciar.

## Consecuencias

- **A favor:** una sola base, un solo backup, transacciones. Borrar un documento borra sus fragmentos por cascada. El filtro multi-tenant es un `WHERE` más, igual que en el resto de la app. En desarrollo y tests corre igual con **PGlite + pgvector**, sin instalar nada.
- **En contra:** el índice HNSW es aproximado y hace el filtro por negocio *después* de buscar candidatos. Con millones de fragmentos y muchos negocios, un negocio chico podría recibir menos resultados de los pedidos. Si pasa, las salidas son particionar por negocio o subir `hnsw.ef_search`.
- **Obliga a:** usar un PostgreSQL con pgvector en producción (Neon lo trae; la imagen de Docker Compose es `pgvector/pgvector`).
