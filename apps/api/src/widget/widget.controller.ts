import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { MessageDto } from '../conversations/conversations.dto.js';
import { ConversationsService } from '../conversations/conversations.service.js';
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
    private readonly conversations: ConversationsService,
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

  /**
   * Empieza una conversación. El token que devuelve se guarda en el navegador
   * del visitante y va en el header X-Visitor-Token de los pedidos siguientes.
   */
  @Post('conversations')
  async start(@Param('key') key: string) {
    const { businessId } = await this.find(key);
    const { id, token } = await this.conversations.start(businessId);
    return { id, token, status: 'bot' };
  }

  /** La conversación con sus mensajes (para retomarla al recargar la página). */
  @Get('conversations/:id')
  async history(
    @Param('key') key: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-visitor-token') token: string | undefined,
  ) {
    const { businessId } = await this.find(key);
    const conversation = await this.conversations.forVisitor(
      businessId,
      id,
      required(token),
    );
    const messages = await this.conversations.messages(id);
    return {
      id,
      status: conversation.status,
      agentName: conversation.assignedTo?.name ?? null,
      messages: messages.map(
        ({ role, text, authorName, sources, createdAt }) => ({
          role,
          text,
          authorName,
          sources,
          createdAt,
        }),
      ),
    };
  }

  /**
   * Mensaje del visitante. Si lo atiende el asistente, la respuesta llega en
   * streaming (Server-Sent Events, igual que /ask). Si lo atiende una
   * persona, responde 202 y la respuesta llega después por el WebSocket.
   */
  @Post('conversations/:id/messages')
  async message(
    @Param('key') key: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-visitor-token') token: string | undefined,
    @Body() body: MessageDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { businessId } = await this.find(key);
    const result = await this.conversations.visitorMessage(
      businessId,
      id,
      required(token),
      body.text,
    );
    if (result.mode === 'bot') {
      await sendEvents(req, res, result.events);
    } else {
      res.status(202).json({ status: result.status });
    }
  }

  /** "Quiero hablar con una persona". */
  @Post('conversations/:id/handoff')
  @HttpCode(200)
  async handoff(
    @Param('key') key: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-visitor-token') token: string | undefined,
  ) {
    const { businessId } = await this.find(key);
    const conversation = await this.conversations.handoff(
      businessId,
      id,
      required(token),
    );
    return { status: conversation.status };
  }

  /** Ticket para el WebSocket de esta conversación (mensajes de la persona que atiende). */
  @Post('conversations/:id/ticket')
  @HttpCode(200)
  async ticket(
    @Param('key') key: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-visitor-token') token: string | undefined,
  ) {
    const { businessId } = await this.find(key);
    await this.conversations.forVisitor(businessId, id, required(token));
    return this.conversations.ticketForVisitor(businessId, id);
  }

  private async find(key: string) {
    const widget = /^[a-f0-9]{32}$/.test(key)
      ? await this.repository.findByKey(key)
      : undefined;
    if (!widget) throw new NotFoundException('Widget no encontrado');
    return widget;
  }
}

function required(token: string | undefined) {
  if (!token) throw new UnauthorizedException('Falta X-Visitor-Token');
  return token;
}
