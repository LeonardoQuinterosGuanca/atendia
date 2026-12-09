import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsRepository } from './conversations.repository.js';
import { ConversationsService } from './conversations.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RealtimeHub } from './realtime.hub.js';

@Module({
  imports: [DocumentsModule],
  controllers: [ConversationsController],
  providers: [
    ConversationsRepository,
    ConversationsService,
    RealtimeHub,
    RealtimeGateway,
  ],
  exports: [ConversationsService],
})
export class ConversationsModule {}
