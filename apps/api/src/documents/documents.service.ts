import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { BillingService } from '../billing/billing.service.js';
import type { User } from '../users/user.js';
import { DocumentQueue } from './document.queue.js';
import { DocumentsRepository } from './documents.repository.js';
import { detectMimeType, SUPPORTED_TYPES } from './text-extraction.js';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly repository: DocumentsRepository,
    private readonly queue: DocumentQueue,
    private readonly billing: BillingService,
  ) {}

  /**
   * Guarda el archivo y lo encola. Responde enseguida con el documento en
   * "pending": el procesamiento (que puede tardar) corre aparte.
   */
  async upload(user: User, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Falta el archivo (campo "file")');
    if (file.size === 0) throw new BadRequestException('El archivo está vacío');

    // Multer lee el nombre como latin1; así "preguntas-frecuentes-ñ.pdf" llega bien.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const mimeType = detectMimeType(name);
    if (!mimeType) {
      throw new UnsupportedMediaTypeException(
        `Formatos aceptados: ${Object.keys(SUPPORTED_TYPES).join(', ')}`,
      );
    }
    await this.billing.assertCanAddDocument(user.businessId);

    const document = await this.repository.create({
      businessId: user.businessId,
      name,
      mimeType,
      file: file.buffer,
    });
    await this.queue.enqueue(document.id);
    return document;
  }

  list(user: User) {
    return this.repository.list(user.businessId);
  }

  async get(user: User, id: string) {
    const document = await this.repository.findInBusiness(id, user.businessId);
    if (!document) throw new NotFoundException();
    return document;
  }

  async remove(user: User, id: string) {
    await this.get(user, id); // 404 si no es de este negocio
    // Los fragmentos se borran solos (ON DELETE CASCADE).
    await this.repository.deleteInBusiness(id, user.businessId);
  }
}
