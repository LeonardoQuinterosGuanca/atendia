import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { User } from '../users/user.js';
import { MessageDto } from './conversations.dto.js';
import { ConversationsService } from './conversations.service.js';

/**
 * La bandeja del panel: conversaciones del widget en vivo. Cualquier persona
 * del equipo (dueño o empleado) puede tomarlas y responder.
 */
@ApiTags('conversaciones')
@ApiBearerAuth()
@Controller()
export class ConversationsController {
  constructor(private readonly service: ConversationsService) {}

  /**
   * Ticket de un solo uso (30 s) para abrir el WebSocket del panel:
   * `wss://.../ws?ticket=...`. Llegan los cambios de todas las
   * conversaciones del negocio.
   */
  @Post('realtime/ticket')
  @HttpCode(200)
  @Can.Anyone()
  ticket(@CurrentUser() user: User) {
    return this.service.ticketForBusiness(user.businessId);
  }

  /** Las conversaciones abiertas, primero las que esperan a una persona. */
  @Get('conversations')
  @Can.Anyone()
  list(@CurrentUser() user: User) {
    return this.service.listActive(user.businessId);
  }

  /** Una conversación con todos sus mensajes. */
  @Get('conversations/:id')
  @Can.Anyone()
  get(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.history(user.businessId, id);
  }

  /** Tomarla: el asistente deja de responder y contesta una persona. */
  @Post('conversations/:id/take')
  @HttpCode(200)
  @Can.Anyone()
  take(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.take(user, id);
  }

  /** Responderle al visitante (si nadie la había tomado, la toma). */
  @Post('conversations/:id/messages')
  @Can.Anyone()
  reply(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MessageDto,
  ) {
    return this.service.agentMessage(user, id, body.text);
  }

  /** Devolvérsela al asistente. */
  @Post('conversations/:id/release')
  @HttpCode(200)
  @Can.Anyone()
  release(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.release(user, id);
  }

  @Post('conversations/:id/close')
  @HttpCode(200)
  @Can.Anyone()
  close(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.close(user, id);
  }
}
