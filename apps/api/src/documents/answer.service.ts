import { Injectable } from '@nestjs/common';
import { AiProvider } from '../ai/ai.provider.js';
import { DocumentsRepository } from './documents.repository.js';

// Cuántos fragmentos se le pasan al modelo como contexto.
const TOP_K = 5;

export const NOT_FOUND_ANSWER =
  'No encontré esa información en los documentos del negocio. Te recomiendo consultarlo directamente.';

export interface Source {
  documentId: string;
  documentName: string;
  page: number | null;
  excerpt: string;
  /** Similitud con la pregunta, de 0 a 1. */
  score: number;
}

export interface Answer {
  found: boolean;
  answer: string;
  sources: Source[];
}

/**
 * RAG: buscar los fragmentos relevantes del negocio y que el modelo responda
 * solo con ellos, citando de dónde sacó cada cosa.
 */
@Injectable()
export class AnswerService {
  constructor(
    private readonly repository: DocumentsRepository,
    private readonly ai: AiProvider,
  ) {}

  async ask(businessId: string, question: string): Promise<Answer> {
    // 1. La pregunta, convertida al mismo espacio de vectores que los fragmentos.
    const embedding = await this.ai.embedQuery(question);

    // 2. Los fragmentos más cercanos de ESTE negocio, si son lo bastante cercanos.
    const results = await this.repository.search(businessId, embedding, TOP_K);
    const relevant = results.filter((r) => r.distance <= this.ai.maxDistance);

    // Sin nada relevante ni se llama al modelo: ahorra plata y no inventa.
    if (relevant.length === 0) return notFound();

    // 3. El modelo responde con esos fragmentos y dice cuáles usó.
    const context = relevant.map((r, i) => ({ ...r, ref: i + 1 }));
    const generated = await this.ai.answer(question, context);
    if (!generated.found) return notFound();

    const cited = [...new Set(generated.citations)]
      .map((ref) => context.find((chunk) => chunk.ref === ref))
      .filter((chunk) => chunk !== undefined);

    return {
      found: true,
      answer: generated.answer,
      sources: cited.map((chunk) => ({
        documentId: chunk.documentId,
        documentName: chunk.documentName,
        page: chunk.page,
        excerpt: excerpt(chunk.content),
        score: Math.round((1 - chunk.distance) * 100) / 100,
      })),
    };
  }
}

const notFound = (): Answer => ({
  found: false,
  answer: NOT_FOUND_ANSWER,
  sources: [],
});

function excerpt(text: string, max = 240) {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}
