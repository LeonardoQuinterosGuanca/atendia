# Postmortem: el asistente dejó de responder después de un arreglo de latencia

- **Fecha del incidente:** 8 y 9 de diciembre de 2026 (horas en Argentina, UTC−3)
- **Duración:** desde el deploy del 8/12 a las ~20:40 hasta el deploy del arreglo (unas 4 horas hasta la detección)
- **Severidad:** alta para el producto (ninguna pregunta se respondía); impacto real bajo (todavía no hay negocios usándolo, solo la cuenta de prueba)
- **Formato:** sin culpables. El objetivo es entender qué en el proceso dejó pasar el error, no quién lo cometió.

## Resumen

Para que la primera palabra del asistente llegara antes, se configuró Gemini con el nivel de pensamiento `MINIMAL`. El modelo en producción, `gemini-3.8-flash`, **no acepta ese nivel** (acepta `LOW`, `MEDIUM` y `HIGH`). Desde ese deploy, cada pregunta, del widget o del panel, terminó en "No se pudo generar la respuesta". El CI estaba en verde porque los tests usan un modelo local y nunca llaman a Gemini. Nadie verificó el cambio en producción, y el error no aparecía en ningún tablero: se detectó por casualidad, unas 4 horas después, al medir la latencia para este documento.

## Línea de tiempo

| Hora | Qué pasó |
| --- | --- |
| 8/12 20:29–20:36 | Pruebas en producción: el asistente responde bien, citando el PDF, pero la primera palabra tarda unos 38 s. |
| 20:38 | Se sube `99ff135` ("pensamiento mínimo en Gemini"): `thinkingLevel: MINIMAL` por defecto. El CI pasa. Render despliega solo. |
| ~20:40 | Se empieza a medir la latencia después del deploy, pero la medición se corta antes de terminar. **El cambio queda sin verificar.** |
| ~20:40 → | Toda pregunta falla. La API registra el error en el log de Render y le manda al cliente un evento `error`. Las preguntas que fallan no se guardan, así que el panel y las estadísticas no muestran nada raro. |
| 9/12 ~00:30 | Al medir de nuevo, las cinco preguntas de prueba (las mismas que antes sí se respondían) vuelven sin respuesta. Mirando el stream crudo aparece `event: error`. |
| ~00:35 | Se encuentra la causa: según la documentación de Gemini, `gemini-3.8-flash` no acepta `MINIMAL`. |
| ~00:40 | Arreglo: `LOW` por defecto y una red de seguridad en el proveedor (abajo). Tests nuevos, todo en verde. |
| 00:44 | Deploy de `130e907`. El asistente vuelve a responder citando el PDF. CI en verde. |
| 00:45–00:50 | Nueva medición: las respuestas que salen tardan 27–51 s, y **algunas preguntas fallan en menos de 1 s**, también después de una pausa de 70 s. Es otra falla, intermitente, todavía sin causa confirmada (ver abajo). |

## Causa

**Directa:** se mandó `thinkingConfig.thinkingLevel = MINIMAL` a un modelo que no lo acepta. Gemini responde 400 y la API no tenía otro camino.

**Por qué pasó el control:**

1. **Los tests no tocan Gemini.** A propósito: el `AiProvider` es intercambiable y los tests usan un modelo local determinista ([ADR 0003](../adr/0003-proveedor-de-ia-intercambiable.md)). Es la decisión correcta para el costo y la estabilidad del CI, pero deja sin probar justo el código que habla con el servicio real.
2. **El nivel se eligió por el nombre del parámetro, no por el modelo.** La documentación lista qué niveles acepta cada modelo, y no se cruzó con el modelo configurado.
3. **No hubo verificación después del deploy.** La medición se cortó y el cambio se dio por bueno.
4. **El error era invisible.** Solo se guardan las preguntas que llegan a una respuesta. Una pregunta que falla queda en el log del servidor y en ningún otro lado: sin alertas, sin contador, sin nada en las estadísticas.

## Un dato que el incidente dejó en duda

Al medir el 9/12, despertar el servicio del plan gratis de Render tardó **37,9 s**. La medición original de "38 s hasta la primera palabra" no separó el arranque en frío del tiempo de Gemini, así que **es posible que buena parte de esa demora fuera el servicio dormido y no el modelo**. El arreglo de latencia se hizo sin esa separación. A partir de ahora toda medición despierta primero el servicio con `/health` y mide aparte.

**Actualización (9/12, después del arreglo):** con el servicio ya despierto (`/health` en 1,2 s), la primera palabra tardó **27 s y 51 s**, y otras dos respuestas seguidas tardaron 69 s entre las dos. O sea que el arranque en frío existe, pero **no explica la demora**: Gemini sí tarda decenas de segundos. La duda queda resuelta en contra de la hipótesis.

## Segunda falla: cuota diaria agotada

Después del arreglo, cerca de la mitad de las preguntas de prueba terminaron en `event: error` en menos de un segundo, sin que el modelo llegara a escribir nada. El log de Render lo confirmó:

```
ApiError 429 RESOURCE_EXHAUSTED: Generate content requests per day limit exceeded on Free Tier.
quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier, model: gemini-3.8-flash, quotaValue: 20
Please retry in 4h9m44s
```

**El plan gratis de `gemini-3.8-flash` permite 20 respuestas por día y por proyecto.** Las pruebas del 8/12, los reintentos del incidente y las mediciones de esta noche se la comieron. Con un solo negocio real, 20 preguntas por día no alcanzan ni para empezar: el modelo elegido no servía para el producto, más allá del incidente.

Agravante: el visitante veía el mismo "No se pudo generar la respuesta" que ante un error de código, y el log mostraba un JSON de 40 líneas. Desde afuera, una cuota agotada y un bug eran indistinguibles.

### Resultado

Con el servicio despierto, en producción, después del deploy de `480d826` (9/12 01:04):

| | Primera palabra | Respuesta completa |
| --- | --- | --- |
| `gemini-3.8-flash`, nivel por defecto (medio) | 27–51 s | 28–52 s |
| `gemini-3.5-flash-lite`, nivel por defecto (mínimo) | **1,1–1,3 s** | **1,3–1,9 s** |

Unas 25 veces más rápido, con respuestas igual de correctas y citadas en las 4 preguntas de prueba.

### Qué se cambió por esta falla

- **Modelo por defecto `gemini-3.5-flash-lite`** (estable según la documentación de Gemini, el más rápido de la línea 3.5 y con razonamiento mínimo por defecto). La cuota es por modelo: cambiar de modelo no comparte el límite agotado de `gemini-3.8-flash`. Los números exactos del plan gratis no están en la documentación; se ven en AI Studio.
- **`GEMINI_THINKING_LEVEL` sin valor por defecto:** si no se define, no se manda y se usa el nivel por defecto del modelo, que es el que el modelo seguro acepta.
- **El 429 es un error propio (`AiQuotaError`):** el visitante ve "El asistente recibió muchas consultas y está en pausa. Probá de nuevo en un rato." y el log registra una advertencia de una línea en vez del JSON entero.

## Qué se cambió

- **`LOW` por defecto** (`GEMINI_THINKING_LEVEL`), que `gemini-3.8-flash` acepta. El comentario en `env.ts` advierte que no todos los modelos aceptan todos los niveles.
- **Red de seguridad en `GeminiAiProvider`:** si Gemini rechaza el pedido con un 400, se registra el error con el detalle y se repite **sin** `thinkingConfig`, con el nivel por defecto del modelo. Mejor una respuesta lenta que ninguna. Desde ahí, las preguntas siguientes ya no mandan el nivel rechazado. Cualquier otro error (503, clave inválida) se propaga como antes.
- **Tests propios del proveedor** (`gemini-ai.provider.spec.ts`), con el cliente de Gemini reemplazado: el 400 cae a la respuesta sin nivel y otros errores no se esconden.

**Mitigación inmediata, sin esperar el deploy:** definir `GEMINI_THINKING_LEVEL=LOW` en las variables de entorno de Render.

## Qué salió bien

- La causa se encontró en minutos: el stream SSE manda un evento `error` explícito y el código tenía un solo lugar donde se arma el pedido a Gemini.
- El nivel de pensamiento ya era configurable por variable de entorno, así que había una salida sin tocar código.
- El arreglo entra con tests que reproducen el problema sin red.

## Qué salió mal

- Se subió un cambio que toca un servicio externo sin probarlo contra ese servicio.
- Se cortó la verificación y no se retomó.
- Pasaron horas sin que ninguna señal avisara.
- El diagnóstico original de latencia probablemente mezcló dos causas.

## Acciones

| Acción | Para qué | Estado |
| --- | --- | --- |
| `LOW` por defecto y red de seguridad ante un 400 | Que una configuración inválida degrade en vez de cortar el servicio | Hecho |
| Tests del proveedor con el cliente reemplazado | Cubrir el código que habla con Gemini | Hecho |
| Prueba automática después de cada deploy: una pregunta real al widget, falla si llega `event: error` | Detectar en minutos, no en horas | Hecho: `.github/workflows/smoke.yml`, con `/health` informando el commit |
| Registrar las preguntas que fallan, mostrarlas en el panel y mandar los errores a Sentry | Que una caída se vea en el tablero | Hecho: tabla `answer_failures`, aviso en Estadísticas y Sentry opcional |
| Medir latencia separando el arranque en frío del modelo | Saber cuánto tarda de verdad Gemini | Hecho: 27–51 s con el servicio despierto |
| Pasar a `gemini-3.5-flash-lite` y separar la cuota agotada de los errores | Cerrar la segunda falla y bajar la latencia | Hecho: primera palabra en 1,1–1,3 s (antes 27–51 s) |
| Revisar en AI Studio la cuota real del modelo nuevo y decidir si hace falta el plan pago | Que la cuota alcance para un negocio real | Pendiente |
| Antes de cambiar un parámetro de un servicio externo, revisar la documentación del **modelo concreto** que está configurado | Evitar la misma clase de error | Práctica |
