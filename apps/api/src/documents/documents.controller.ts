import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { User } from '../users/user.js';
import { AnswerService } from './answer.service.js';
import { DocumentPolicy } from './document.policy.js';
import { AskDto, ListQuestionsDto, StatsQueryDto } from './documents.dto.js';
import { QuestionsRepository } from './questions.repository.js';
import { sendEvents } from './sse.js';
import { DocumentsService } from './documents.service.js';

@ApiTags('documents')
@ApiBearerAuth()
@Controller()
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly answerService: AnswerService,
    private readonly questions: QuestionsRepository,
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
    return this.answerService.ask(user.businessId, body.question, 'api');
  }

  /**
   * Lo mismo que /ask, pero la respuesta llega de a pedazos (Server-Sent
   * Events: "delta" con texto y al final "done" con las fuentes). La usa el
   * panel para probar el asistente.
   */
  @Post('ask/stream')
  @Can.Anyone()
  async askStream(
    @CurrentUser() user: User,
    @Body() body: AskDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    await sendEvents(
      req,
      res,
      this.answerService.stream(user.businessId, body.question, 'panel'),
    );
  }

  /** Lo que preguntaron los clientes. Con found=false, lo que quedó sin respuesta. */
  @Get('questions')
  @Can.Anyone()
  listQuestions(@CurrentUser() user: User, @Query() query: ListQuestionsDto) {
    return this.questions.list(user.businessId, {
      found: query.found,
      limit: query.limit ?? 50,
    });
  }

  /** Cuántas preguntas se respondieron y cuántas no. */
  @Get('questions/stats')
  @Can.Anyone()
  questionStats(@CurrentUser() user: User) {
    return this.questions.stats(user.businessId);
  }

  /**
   * Estadísticas de los últimos días: por día, por canal (widget, panel, API)
   * y las preguntas sin respuesta que más se repiten.
   */
  @Get('stats')
  @Can.Anyone()
  stats(@CurrentUser() user: User, @Query() query: StatsQueryDto) {
    return this.questions.report(
      user.businessId,
      query.days ?? 30,
      query.tzOffset ?? 0,
    );
  }
}
