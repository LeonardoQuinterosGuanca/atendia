import { z } from 'zod';

// Variables de entorno validadas al arrancar: si falta algo o está mal,
// la app no levanta y el error dice qué variable revisar.
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    // Sin DATABASE_URL se usa PGlite (PostgreSQL dentro de Node): en memoria,
    // o en PGLITE_DATA_DIR si está definida.
    DATABASE_URL: z.url().optional(),
    PGLITE_DATA_DIR: z.string().min(1).optional(),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET necesita al menos 32 caracteres'),
    JWT_ISSUER: z.string().default('atendia-api'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    // Orígenes del panel web que pueden llamar a la API, separados por coma.
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3001')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    // Preguntas al widget público por IP: cada una gasta una llamada a la IA.
    WIDGET_RATE_LIMIT_PER_MINUTE: z.coerce
      .number()
      .int()
      .positive()
      .default(20),
    // Sin GEMINI_API_KEY la API usa un modelo local de prueba (sin IA real):
    // sirve para los tests y para correrla sin cuenta de Google.
    GEMINI_API_KEY: z.string().min(1).optional(),
    // Flash-Lite: el más rápido de la línea 3.5. La cuota del plan gratis es
    // por modelo (gemini-3.8-flash tiene 20 pedidos por día); la de cada modelo
    // se ve en AI Studio. Ver el postmortem del 8/12.
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
    GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
    // Cuánto "piensa" el modelo antes de responder. Sin definir, el del modelo
    // (Flash-Lite: el mínimo). No todos los modelos aceptan todos los niveles:
    // gemini-3.8-flash no acepta MINIMAL (ver
    // docs/postmortems/2026-12-08-asistente-sin-respuestas.md).
    GEMINI_THINKING_LEVEL: z
      .enum(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'])
      .optional(),
    // Con REDIS_URL los documentos se procesan en una cola de BullMQ (con
    // reintentos y en segundo plano); sin ella, en el mismo proceso.
    REDIS_URL: z.url().optional(),
    MAX_UPLOAD_MB: z.coerce.number().positive().default(5),
    // Cuántos proxies hay delante (Render, Railway, un nginx...). Sin esto,
    // detrás de un proxy todas las visitas parecen venir de la misma IP y
    // compartirían el límite de pedidos.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    // Con SENTRY_DSN los errores se reportan a Sentry; sin ella, solo al log.
    SENTRY_DSN: z.url().optional(),
    // El commit que está corriendo. Render la define sola; /health la muestra
    // para que la prueba posterior al deploy sepa cuándo terminó.
    RENDER_GIT_COMMIT: z.string().optional(),
    // Render la define sola (https://<servicio>.onrender.com).
    RENDER_EXTERNAL_URL: z.url().optional(),
    // Dónde está el panel, para que Mercado Pago vuelva ahí después de pagar.
    // Sin definir: RENDER_EXTERNAL_URL/panel, o el panel de desarrollo.
    PANEL_URL: z.url().optional(),
    // Plan Pro con Mercado Pago. Sin el access token, en producción no se
    // puede contratar; en desarrollo y tests se usa un cobro simulado.
    MERCADOPAGO_ACCESS_TOKEN: z.string().min(1).optional(),
    // Para verificar la firma de los webhooks (Tus integraciones > Webhooks).
    MERCADOPAGO_WEBHOOK_SECRET: z.string().min(1).optional(),
    PRO_PRICE_ARS: z.coerce.number().positive().default(15000),
    FREE_ANSWERS_PER_MONTH: z.coerce.number().int().positive().default(100),
    FREE_DOCUMENTS: z.coerce.number().int().positive().default(5),
    PRO_ANSWERS_PER_MONTH: z.coerce.number().int().positive().default(3000),
    PRO_DOCUMENTS: z.coerce.number().int().positive().default(100),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.DATABASE_URL, {
    message: 'En producción DATABASE_URL es obligatoria',
    path: ['DATABASE_URL'],
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  // Una variable vacía (`DATABASE_URL=`) cuenta como no definida.
  const defined = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== ''),
  );
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    throw new Error(
      `Configuración inválida:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
