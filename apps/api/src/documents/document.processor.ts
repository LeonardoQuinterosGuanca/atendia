import { Injectable, Logger } from '@nestjs/common';
import { AiProvider } from '../ai/ai.provider.js';
import { chunkPages } from './chunking.js';
import { reportError } from '../observability/error-reporting.js';
import { DocumentsRepository } from './documents.repository.js';
import { extractPages } from './text-extraction.js';

/** Errores que no se arreglan reintentando (archivo vacío, PDF escaneado...). */
export class UnprocessableDocumentError extends Error {}

/**
 * El trabajo pesado de un documento: sacar el texto, partirlo en fragmentos,
 * calcular sus embeddings y guardarlos. Lo corre la cola, nunca el pedido HTTP.
 */
@Injectable()
export class DocumentProcessor {
  private readonly logger = new Logger(DocumentProcessor.name);

  constructor(
    private readonly repository: DocumentsRepository,
    private readonly ai: AiProvider,
  ) {}

  /**
   * `finalAttempt`: si falla y no quedan reintentos, el documento queda como
   * fallido con el motivo; si quedan, se relanza el error para que la cola
   * lo reintente.
   */
  async process(documentId: string, { finalAttempt = true } = {}) {
    const document = await this.repository.findForProcessing(documentId);
    if (!document) return; // lo borraron antes de que le tocara

    await this.repository.markProcessing(documentId);
    try {
      const pages = await extractPages(document.file, document.mimeType);
      const textChunks = chunkPages(pages);
      if (textChunks.length === 0) {
        throw new UnprocessableDocumentError(
          'No se encontró texto. Si es un PDF escaneado, probá con uno que tenga el texto seleccionable.',
        );
      }
      const embeddings = await this.ai.embedDocuments(
        textChunks.map((chunk) => chunk.content),
      );
      await this.repository.saveChunks(
        documentId,
        document.businessId,
        textChunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i] })),
      );
      this.logger.log(
        `Documento ${documentId} listo: ${textChunks.length} fragmentos`,
      );
    } catch (error) {
      const permanent = error instanceof UnprocessableDocumentError;
      if (finalAttempt || permanent) {
        this.logger.warn(`Documento ${documentId} falló: ${String(error)}`);
        if (!permanent) reportError(error, { documentId });
        await this.repository.markFailed(
          documentId,
          permanent
            ? error.message
            : 'No se pudo procesar el documento. Probá subirlo de nuevo.',
        );
        return;
      }
      throw error;
    }
  }
}
