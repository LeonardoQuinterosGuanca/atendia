# 0003. Proveedor de IA intercambiable, con un modelo local para tests

- **Estado:** aceptada
- **Fecha:** 2026-12-08 (etapa 2)

## Contexto

La app necesita dos cosas de un modelo: embeddings (para buscar) y una respuesta en streaming (para contestar). Llamar a Gemini en los tests los haría lentos, inestables (dependen de la red y de los límites de uso) y con costo. Además, cualquiera que clone el repo tendría que conseguir una clave para ver la app funcionando.

## Decisión

Los servicios dependen de una clase abstracta `AiProvider` (`embedDocuments`, `embedQuery`, `streamAnswer`, `maxDistance`). Nest inyecta una de dos implementaciones según la configuración:

- **`GeminiAiProvider`** si hay `GEMINI_API_KEY`.
- **`LocalAiProvider`** si no: embeddings armados con las palabras del texto y una respuesta que copia la oración que más palabras comparte con la pregunta. Es determinista, no usa red y respeta el mismo contrato (citas `[n]`, marca de "no encontrado").

## Alternativas descartadas

- **Mockear el SDK de Gemini en cada test.** Ata los tests a detalles del SDK y no sirve para correr la app sin clave.
- **Grabar y reproducir respuestas reales (fixtures HTTP).** Más fiel, pero las grabaciones se desactualizan con cada cambio de prompt o de modelo.

## Consecuencias

- **A favor:** 72 tests sin red ni costo. La app corre sin clave. Cambiar de proveedor (Claude, OpenAI, un modelo propio) es escribir una clase nueva.
- **En contra, y aprendido a los golpes:** los tests **nunca ejercitan el código de `GeminiAiProvider`** contra el servicio real. Un parámetro que Gemini rechaza pasa el CI en verde y rompe producción. Eso pasó: ver el [postmortem del 8/12](../postmortems/2026-12-08-asistente-sin-respuestas.md). Desde entonces el proveedor tiene tests propios con el cliente reemplazado, y una prueba automática le hace una pregunta real a producción después de cada deploy.
