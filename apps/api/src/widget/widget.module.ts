import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import {
  PublicWidgetController,
  WidgetSettingsController,
} from './widget.controller.js';
import { WidgetPolicy } from './widget.policy.js';
import { WidgetRepository } from './widget.repository.js';

@Module({
  imports: [DocumentsModule],
  controllers: [WidgetSettingsController, PublicWidgetController],
  providers: [WidgetRepository, WidgetPolicy],
})
export class WidgetModule {}
