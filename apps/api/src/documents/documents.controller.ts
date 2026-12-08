import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { User } from '../users/user.js';
import { AnswerService } from './answer.service.js';
import { DocumentPolicy } from './document.policy.js';
import { AskDto } from './documents.dto.js';
import { DocumentsService } from './documents.service.js';

@ApiTags('documents')
@ApiBearerAuth()
@Controller()
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly answerService: AnswerService,
  ) {}

  /**
   * Sube un PDF, .txt o .md. Responde 202 enseguida: el texto, los fragmentos
   * y los embeddings se procesan en la cola. Consultá GET /documents/{id}
   * hasta que el estado sea "ready".
   */
  @Post('documents')
  @HttpCode(202)
  @Can(DocumentPolicy, 'manage')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  upload(
    @CurrentUser() user: User,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.documentsService.upload(user, file);
  }

  /** Los documentos del negocio, con su estado de procesamiento. */
  @Get('documents')
  @Can.Anyone()
  list(@CurrentUser() user: User) {
    return this.documentsService.list(user);
  }

  /** Un documento: "pending", "processing", "ready" o "failed" (con el motivo). */
  @Get('documents/:id')
  @Can.Anyone()
  get(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.documentsService.get(user, id);
  }

  /** Lo borra junto con sus fragmentos: el asistente deja de usarlo. */
  @Delete('documents/:id')
  @HttpCode(204)
  @Can(DocumentPolicy, 'manage')
  async remove(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.documentsService.remove(user, id);
  }

  /**
   * Pregunta como lo haría un cliente. Responde solo con la información de
   * los documentos del negocio y cita de dónde la sacó; si no está, lo dice.
   */
  @Post('ask')
  @HttpCode(200)
  @Can.Anyone()
  ask(@CurrentUser() user: User, @Body() body: AskDto) {
    return this.answerService.ask(user.businessId, body.question);
  }
}
