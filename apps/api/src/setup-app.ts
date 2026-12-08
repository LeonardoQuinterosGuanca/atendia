import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import type { Env } from './config/env.js';

/**
 * Lo que comparten main.ts y los tests e2e, para que los tests prueben la
 * misma app que corre en producción.
 */
export function setupApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });

  // Headers de seguridad (sin contenido embebible, sin sniffing de tipos, etc.).
  app.use(helmet());
  app.enableCors({ origin: origins });
  // Rechaza con 403 los POST/PUT/DELETE que vienen de páginas de otros sitios.
  app.enableCsrfProtection({ trustedOrigins: origins });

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
