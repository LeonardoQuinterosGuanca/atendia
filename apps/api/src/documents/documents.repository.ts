import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, cosineDistance, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import { businesses, chunks, documents } from '../database/schema.js';

// Lo que se devuelve de un documento: todo menos el archivo.
const summary = {
  id: documents.id,
  name: documents.name,
  mimeType: documents.mimeType,
  sizeBytes: documents.sizeBytes,
  status: documents.status,
  error: documents.error,
  chunkCount: documents.chunkCount,
  createdAt: documents.createdAt,
  processedAt: documents.processedAt,
};

export interface NewChunk {
  page: number | null;
  content: string;
  embedding: number[];
}

export interface SearchResult {
  documentId: string;
  documentName: string;
  page: number | null;
  content: string;
  distance: number;
}

@Injectable()
export class DocumentsRepository {
  /** Por dónde consultar lo que no está en los documentos, si el negocio lo cargó. */
  async businessContact(businessId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ contact: businesses.contact })
      .from(businesses)
      .where(eq(businesses.id, businessId));
    return row?.contact ?? null;
  }

  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(input: {
    businessId: string;
    name: string;
    mimeType: string;
    file: Buffer;
  }) {
    const [row] = await this.db
      .insert(documents)
      .values({ ...input, sizeBytes: input.file.length })
      .returning(summary);
    return row;
  }

  list(businessId: string) {
    return this.db
      .select(summary)
      .from(documents)
      .where(eq(documents.businessId, businessId))
      .orderBy(desc(documents.createdAt));
  }

  async findInBusiness(id: string, businessId: string) {
    const [row] = await this.db
      .select(summary)
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.businessId, businessId)));
    return row;
  }

  async deleteInBusiness(id: string, businessId: string) {
    await this.db
      .delete(documents)
      .where(and(eq(documents.id, id), eq(documents.businessId, businessId)));
  }

  /** Lo que necesita el worker para procesarlo. */
  async findForProcessing(id: string) {
    const [row] = await this.db
      .select({
        id: documents.id,
        businessId: documents.businessId,
        mimeType: documents.mimeType,
        file: documents.file,
      })
      .from(documents)
      .where(eq(documents.id, id));
    return row;
  }

  async markProcessing(id: string) {
    await this.db
      .update(documents)
      .set({ status: 'processing', error: null })
      .where(eq(documents.id, id));
  }

  async markFailed(id: string, error: string) {
    await this.db
      .update(documents)
      .set({ status: 'failed', error, processedAt: new Date() })
      .where(eq(documents.id, id));
  }

  /**
   * Reemplaza los fragmentos y marca el documento como listo, todo junto: si
   * un reintento procesa el mismo documento, no quedan fragmentos duplicados.
   */
  async saveChunks(documentId: string, businessId: string, rows: NewChunk[]) {
    await this.db.transaction(async (tx) => {
      await tx.delete(chunks).where(eq(chunks.documentId, documentId));
      if (rows.length > 0) {
        await tx.insert(chunks).values(
          rows.map((row, position) => ({
            ...row,
            documentId,
            businessId,
            position,
          })),
        );
      }
      await tx
        .update(documents)
        .set({
          status: 'ready',
          error: null,
          chunkCount: rows.length,
          processedAt: new Date(),
        })
        .where(eq(documents.id, documentId));
    });
  }

  /**
   * Los fragmentos más parecidos a la pregunta, solo del negocio que pregunta
   * y de documentos ya procesados. `<=>` es la distancia coseno de pgvector.
   */
  search(
    businessId: string,
    embedding: number[],
    limit: number,
  ): Promise<SearchResult[]> {
    const distance = cosineDistance(chunks.embedding, embedding);
    return this.db
      .select({
        documentId: chunks.documentId,
        documentName: documents.name,
        page: chunks.page,
        content: chunks.content,
        distance: sql<number>`${distance}`.mapWith(Number),
      })
      .from(chunks)
      .innerJoin(documents, eq(documents.id, chunks.documentId))
      .where(
        and(eq(chunks.businessId, businessId), eq(documents.status, 'ready')),
      )
      .orderBy(distance, asc(chunks.position))
      .limit(limit);
  }
}
