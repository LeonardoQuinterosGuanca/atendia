import './load-env.js';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import { initErrorReporting } from './observability/error-reporting.js';
import { setupApp } from './setup-app.js';
import { swaggerTheme } from './swagger-theme.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  initErrorReporting({
    dsn: config.get('SENTRY_DSN', { infer: true }),
    environment: config.get('NODE_ENV', { infer: true }),
    release: config.get('RENDER_GIT_COMMIT', { infer: true }),
  });
  setupApp(app);

  // Documentación interactiva de la API en /docs.
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Atendía API')
      .setDescription(
        'Asistente con IA que responde a los clientes de cada negocio con su propia información. [← Volver al inicio](/)',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('docs', app, document, {
    customSiteTitle: 'Atendía API',
    customCss: swaggerTheme,
    customfavIcon: '/favicon.svg',
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(config.get('PORT', { infer: true }));
}
await bootstrap();
