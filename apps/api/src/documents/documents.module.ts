import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { BillingModule } from '../billing/billing.module.js';
import type { Env } from '../config/env.js';
import { AnswerService } from './answer.service.js';
import { DocumentPolicy } from './document.policy.js';
import { DocumentProcessor } from './document.processor.js';
import {
  BullDocumentQueue,
  DocumentQueue,
  InlineDocumentQueue,
} from './document.queue.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';
import { QuestionsRepository } from './questions.repository.js';

@Module({
  imports: [
    BillingModule,
    // Archivos en memoria (van directo a la base) y con tamaño máximo.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        limits: {
          fileSize: Math.round(config.get('MAX_UPLOAD_MB') * 1024 * 1024),
          files: 1,
        },
      }),
    }),
  ],
  controllers: [DocumentsController],
  providers: [
    DocumentsRepository,
    DocumentProcessor,
    DocumentsService,
    AnswerService,
    QuestionsRepository,
    DocumentPolicy,
    {
      // BullMQ si hay Redis; si no, en el mismo proceso.
      provide: DocumentQueue,
      inject: [ConfigService, DocumentProcessor],
      useFactory: (
        config: ConfigService<Env, true>,
        processor: DocumentProcessor,
      ) => {
        const redisUrl = config.get('REDIS_URL', { infer: true });
        return redisUrl
          ? new BullDocumentQueue(redisUrl, processor)
          : new InlineDocumentQueue(processor);
      },
    },
  ],
  exports: [DocumentQueue, AnswerService],
})
export class DocumentsModule {}
