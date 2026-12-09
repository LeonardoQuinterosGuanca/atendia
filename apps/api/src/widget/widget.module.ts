import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import {
  PublicWidgetController,
  WidgetSettingsController,
} from './widget.controller.js';
import { WidgetPolicy } from './widget.policy.js';
import { WidgetRepository } from './widget.repository.js';

@Module({
  imports: [DocumentsModule, ConversationsModule],
  controllers: [WidgetSettingsController, PublicWidgetController],
  providers: [WidgetRepository, WidgetPolicy],
})
export class WidgetModule {}
