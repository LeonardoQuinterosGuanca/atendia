import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import type { Env } from './config/env.js';
import { ReportingExceptionFilter } from './observability/error-reporting.js';

// Lo que el widget manda desde la web de cada negocio: preguntas y
// conversaciones. Sin sesión (clave pública y token del visitante).
const PUBLIC_POST =
  /^\/public\/widget\/[a-f0-9]{32}\/(ask|conversations(\/[0-9a-f-]{36}\/(messages|handoff|ticket))?)$/;
const isPublicWidget = (url = '') => url.startsWith('/public/widget/');

/**
 * Lo que comparten main.ts y los tests e2e, para que los tests prueben la
 * misma app que corre en producción.
 */
export function setupApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });
  // La IP real del visitante (para los límites por IP) viene en
  // X-Forwarded-For, pero solo se le cree a los proxies que configuramos.
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));

  // Headers de seguridad (CSP, sin sniffing de tipos, etc.). widget.js se
  // carga desde las webs de los negocios: por eso los recursos se pueden
  // usar desde otros orígenes (Cross-Origin-Resource-Policy).
  const security = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  // El panel (Next.js exportado) arranca con scripts inline que no se pueden
  // firmar con nonce en archivos estáticos: solo ahí se permiten.
  const panelSecurity = helmet({
    contentSecurityPolicy: {
      directives: { scriptSrc: ["'self'", "'unsafe-inline'"] },
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith('/panel') ? panelSecurity : security)(req, res, next),
  );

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
      req.method === 'POST' &&
      (PUBLIC_POST.test(req.path) ||
        req.path === '/billing/webhooks/mercadopago'),
  });

  // WebSocket (/ws) sobre el mismo servidor HTTP: mismo puerto y dominio.
  app.useWebSocketAdapter(new WsAdapter(app));
  // Los 5xx van a Sentry (si está configurado) antes de responder.
  app.useGlobalFilters(
    new ReportingExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos que el DTO no declara
      forbidNonWhitelisted: true, // y si vienen, responde 400
      transform: true,
    }),
  );
  const publicDir = join(process.cwd(), 'public');
  // Next pide los datos que precarga con un nombre plano
  // (__next.!KHBhbmVsKQ.documentos.__PAGE__.txt). En Linux los exporta así,
  // pero en Windows quedan en carpetas (__next.!KHBhbmVsKQ/documentos/...):
  // solo si el archivo plano no existe, se busca la versión en carpetas.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const [path, query] = req.url.split('?');
    const match = /^(\/panel\/(?:.*\/)?__next\.)([^/]+)\.txt$/.exec(path);
    if (
      match &&
      match[2] !== '_tree' &&
      !existsSync(join(publicDir, decodeURIComponent(path)))
    ) {
      req.url = `${match[1]}${match[2].replaceAll('.', '/')}.txt${query ? `?${query}` : ''}`;
    }
    next();
  });
  // La landing (public/index.html) en /, y el panel exportado en /panel
  // (/panel/documentos sirve panel/documentos.html).
  app.useStaticAssets(publicDir, { extensions: ['html'] });
  app.enableShutdownHooks();
}
