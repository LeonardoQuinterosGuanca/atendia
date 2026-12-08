import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AnswerService } from '../documents/answer.service.js';
import { AskDto } from '../documents/documents.dto.js';
import { sendEvents } from '../documents/sse.js';
import type { User } from '../users/user.js';
import { UpdateWidgetDto } from './widget.dto.js';
import { WidgetPolicy } from './widget.policy.js';
import { WidgetRepository } from './widget.repository.js';

@ApiTags('widget')
@ApiBearerAuth()
@Controller('widget/settings')
export class WidgetSettingsController {
  constructor(private readonly repository: WidgetRepository) {}

  /** Clave, saludo y color del widget del negocio. */
  @Get()
  @Can.Anyone()
  get(@CurrentUser() user: User) {
    return this.repository.get(user.businessId);
  }

  @Patch()
  @Can(WidgetPolicy, 'manage')
  update(@CurrentUser() user: User, @Body() body: UpdateWidgetDto) {
    return this.repository.update(user.businessId, body);
  }

  /** Genera una clave nueva; la anterior deja de funcionar. */
  @Post('rotate-key')
  @HttpCode(200)
  @Can(WidgetPolicy, 'manage')
  rotate(@CurrentUser() user: User) {
    return this.repository.rotateKey(user.businessId);
  }
}

/**
 * Lo que usa el widget desde la web del negocio: sin sesión, solo con la
 * clave pública. Acepta pedidos de cualquier origen (CORS y CSRF abiertos
 * solo para estas rutas) y tiene su propio límite por IP.
 */
@ApiTags('widget (público)')
@Public()
@Controller('public/widget/:key')
export class PublicWidgetController {
  constructor(
    private readonly repository: WidgetRepository,
    private readonly answerService: AnswerService,
  ) {}

  /** Nombre del negocio, saludo y color, para dibujar el chat. */
  @Get()
  async config(@Param('key') key: string) {
    const { businessName, greeting, color } = await this.find(key);
    return { businessName, greeting, color };
  }

  /** Pregunta de un cliente. Responde por Server-Sent Events, como /ask/stream. */
  @Post('ask')
  async ask(
    @Param('key') key: string,
    @Body() body: AskDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { businessId } = await this.find(key);
    await sendEvents(
      req,
      res,
      this.answerService.stream(businessId, body.question, 'widget'),
    );
  }

  private async find(key: string) {
    const widget = /^[a-f0-9]{32}$/.test(key)
      ? await this.repository.findByKey(key)
      : undefined;
    if (!widget) throw new NotFoundException('Widget no encontrado');
    return widget;
  }
}
