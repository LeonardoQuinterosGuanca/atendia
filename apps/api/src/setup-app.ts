import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import type { Env } from './config/env.js';

const PUBLIC_ASK = /^\/public\/widget\/[a-f0-9]{32}\/ask$/;
const isPublicWidget = (url = '') => url.startsWith('/public/widget/');

/**
 * Lo que comparten main.ts y los tests e2e, para que los tests prueben la
 * misma app que corre en producción.
 */
export function setupApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });

  // Headers de seguridad (CSP, sin sniffing de tipos, etc.). widget.js se
  // carga desde las webs de los negocios: por eso los recursos se pueden
  // usar desde otros orígenes (Cross-Origin-Resource-Policy).
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // El panel solo desde sus orígenes; el widget público desde cualquier web.
  app.enableCors((req: { url?: string }, callback) => {
    callback(null, {
      origin: isPublicWidget(req.url) ? '*' : origins,
    });
  });
  // Rechaza con 403 los POST/PUT/DELETE que vienen de páginas de otros
  // sitios, salvo las preguntas al widget: esas vienen de otros sitios a
  // propósito, no usan sesión y tienen su propio límite.
  app.enableCsrfProtection({
    trustedOrigins: origins,
    exclude: (req: { method: string; path: string }) =>
      req.method === 'POST' && PUBLIC_ASK.test(req.path),
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos que el DTO no declara
      forbidNonWhitelisted: true, // y si vienen, responde 400
      transform: true,
    }),
  );
  // La landing (public/index.html) en /, con sus estilos y su JS.
  app.useStaticAssets(join(process.cwd(), 'public'));
  app.enableShutdownHooks();
}
