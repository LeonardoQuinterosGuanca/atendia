# 0007. Cobros con suscripciones de Mercado Pago; el webhook solo avisa

- **Estado:** aceptada
- **Fecha:** 2026-12-09

## Contexto

Atendía necesita un plan pago para negocios que usan más el asistente. Cada respuesta cuesta una llamada a la IA, así que el plan Gratis tiene que tener un límite real. Los clientes son negocios de Argentina: tienen que poder pagar en pesos, con tarjeta o dinero en cuenta, todos los meses sin volver a cargar nada.

## Decisión

- **Suscripciones de Mercado Pago sin plan asociado** (`/preapproval`, estado `pending`). La API crea la suscripción y el dueño la paga en el link que devuelve (`init_point`), con el medio que quiera. Mercado Pago cobra todos los meses solo.
- **El webhook solo avisa.** Lo que trae no se usa para cambiar nada: ante un aviso de `subscription_preapproval`, la API le **pregunta a Mercado Pago** el estado de esa suscripción. Un aviso falso, repetido o desordenado no puede regalar Pro ni bajar a nadie. Además se verifica la firma (`x-signature`, HMAC-SHA256 con el secreto de la aplicación) como segunda barrera.
- **Al volver del pago, el panel sincroniza** (`POST /billing/sync`) sin esperar al webhook: el dueño ve Pro al instante y funciona aunque el webhook tarde o falle.
- **Lo pagado se respeta.** `paidUntil` solo lo adelanta una suscripción autorizada. Si se pausa (un pago rechazado), se cancela o se vuelve a suscribir, sigue siendo Pro hasta esa fecha.
- **Los límites se controlan antes de gastar**: antes de llamar a la IA (respuestas del mes) y antes de guardar un archivo (documentos). Responde 402. En el widget, el visitante ve un mensaje neutro y la opción de hablar con una persona; no se le habla del plan del negocio.
- **`PaymentProvider` abstracto**, como `AiProvider`: Mercado Pago en producción y un cobro simulado en desarrollo y tests. En producción sin credenciales no se puede contratar (nadie pasa a Pro sin pagar).
- Precio y límites salen de variables de entorno: se ajustan sin tocar código.

## Alternativas descartadas

- **Stripe.** Mejor documentado, pero no cobra en pesos a negocios argentinos con los medios que usan.
- **Checkout Pro con un pago único por mes.** Obliga al dueño a volver a pagar a mano cada mes.
- **Confiar en el contenido del webhook.** Más simple, pero entonces toda la seguridad depende de la firma, y la documentación de Mercado Pago no la describe completa (el formato se tomó del SDK oficial de Node).
- **Un plan por cada negocio en la base y un cron que cobre.** Sería reimplementar lo que Mercado Pago ya hace, y guardar datos de tarjeta, que no queremos tocar.

## Consecuencias

- **A favor:** no se guarda ningún dato de pago; el estado siempre sale de la fuente real; los tests cubren límites, alta, pausa, baja y permisos sin red.
- **En contra:** la documentación de Mercado Pago es inconsistente en detalles (escribe `canceled` y el SDK `cancelled`; se aceptan los dos). La primera prueba con credenciales de prueba reales puede pedir ajustes.
- **Pendiente:** la renovación mensual no tiene un webhook propio que la API procese (`subscription_authorized_payment` se ignora). Mientras la suscripción siga autorizada es Pro; si un cobro falla, Mercado Pago la pausa y ese aviso sí se procesa.
- Las respuestas se cuentan por mes calendario en UTC.
- **Lo que enseñó la primera prueba real:** Mercado Pago responde `400 "User bad request"` sin más detalle cuando `payer_email` no es el de una cuenta suya. En pruebas, el email de una cuenta de prueba es `test_user_<número del usuario>@testuser.com` (el número sale de su nombre de usuario `TESTUSER<número>`). Por eso un 4xx del proveedor llega al dueño como "revisá que el email sea el de tu cuenta de Mercado Pago", y si no responde, como un 502.
