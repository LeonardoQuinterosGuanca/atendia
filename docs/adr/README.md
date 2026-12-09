# Decisiones de arquitectura (ADR)

Cada archivo registra una decisión que costaría cambiar: qué problema había, qué se eligió, qué se descartó y qué se paga por elegirla. Sirve para que quien llegue después (o yo dentro de seis meses) entienda el porqué sin tener que adivinarlo del código.

| # | Decisión | Estado |
| --- | --- | --- |
| [0001](0001-pgvector-en-postgresql.md) | Embeddings en PostgreSQL con pgvector, no en una base vectorial aparte | Aceptada |
| [0002](0002-cola-bullmq-con-alternativa-en-proceso.md) | Procesar documentos en una cola BullMQ, con alternativa en el mismo proceso | Aceptada |
| [0003](0003-proveedor-de-ia-intercambiable.md) | Depender de un `AiProvider` abstracto, con un modelo local para tests | Aceptada |
| [0004](0004-panel-estatico-servido-por-la-api.md) | Exportar el panel como archivos estáticos y servirlo desde la API | Aceptada |
| [0005](0005-refresh-tokens-rotativos.md) | Refresh tokens que rotan en cada uso y detectan reuso | Aceptada |
| [0006](0006-websocket-solo-para-empujar.md) | Conversaciones en vivo: WebSocket solo para empujar, acciones por REST | Aceptada |
| [0007](0007-cobros-con-mercado-pago.md) | Cobros con suscripciones de Mercado Pago; el webhook solo avisa | Aceptada |

## Formato

Contexto → Decisión → Alternativas descartadas → Consecuencias (buenas y malas). Una decisión no se edita: si cambia, se escribe una nueva que la reemplaza y la vieja pasa a "Reemplazada por 00XX".
