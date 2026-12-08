import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AiProvider } from './ai.provider.js';
import { GeminiAiProvider } from './gemini-ai.provider.js';
import { LocalAiProvider } from './local-ai.provider.js';

@Global()
@Module({
  providers: [
    {
      provide: AiProvider,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const apiKey = config.get('GEMINI_API_KEY', { infer: true });
        if (apiKey) {
          return new GeminiAiProvider(
            apiKey,
            config.get('GEMINI_MODEL'),
            config.get('GEMINI_EMBEDDING_MODEL'),
            config.get('GEMINI_THINKING_LEVEL'),
          );
        }
        if (config.get('NODE_ENV') !== 'test') {
          new Logger('AiModule').warn(
            'Sin GEMINI_API_KEY: se usa el modelo local de prueba (sin IA real).',
          );
        }
        return new LocalAiProvider();
      },
    },
  ],
  exports: [AiProvider],
})
export class AiModule {}
