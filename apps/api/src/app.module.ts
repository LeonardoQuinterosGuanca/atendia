import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth/auth.controller.js';
import { AiModule } from './ai/ai.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv, type Env } from './config/env.js';
import { createDatabase } from './database/database.js';
import { DocumentsModule } from './documents/documents.module.js';
import { HealthController } from './health/health.controller.js';
import { MembersModule } from './members/members.module.js';
import { PublicWidgetController } from './widget/widget.controller.js';
import { WidgetModule } from './widget/widget.module.js';

const MINUTE = 60_000;

@Module({
  imports: [
    // El .env lo carga main.ts (load-env.ts), no este módulo:
    // así los tests no levantan la configuración de desarrollo por accidente.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
    }),

    // La base se crea (y se migra) al arrancar cada instancia de la app.
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (config: ConfigService<Env, true>) => ({
        db: await createDatabase({
          databaseUrl: config.get('DATABASE_URL'),
          pgliteDataDir: config.get('PGLITE_DATA_DIR'),
        }),
      }),
    }),

    // Primero autenticación (quién sos) y después autorización (qué podés
    // hacer): sus guards globales corren en este orden.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET'),
          issuer: config.get('JWT_ISSUER'),
          audience: 'atendia-panel',
          ttl: config.get('ACCESS_TOKEN_TTL'),
        },
        refreshToken: { ttl: '30d', absoluteTtl: '90d' },
      }),
    }),
    AuthorizationModule.forRoot(),

    // Límite general por IP, y uno más estricto para el login, que es donde
    // alguien probaría contraseñas por fuerza bruta.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          name: 'general',
          ttl: MINUTE,
          limit: config.get('RATE_LIMIT_PER_MINUTE'),
        },
        {
          name: 'auth',
          ttl: MINUTE,
          limit: config.get('AUTH_RATE_LIMIT_PER_MINUTE'),
          skipIf: (context) => context.getClass() !== AuthController,
        },
        {
          name: 'widget',
          ttl: MINUTE,
          limit: config.get('WIDGET_RATE_LIMIT_PER_MINUTE'),
          skipIf: (context) => context.getClass() !== PublicWidgetController,
        },
      ],
    }),

    AiModule,
    AuthModule,
    MembersModule,
    DocumentsModule,
    WidgetModule,
    ConversationsModule,
    BillingModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
