import { Injectable, Logger } from '@nestjs/common';
import { AiProvider, AiQuotaError } from '../ai/ai.provider.js';
import { BillingService } from '../billing/billing.service.js';
import type { QuestionSource } from '../database/schema.js';
import { CitationStream } from './citation-stream.js';
import { DocumentsRepository } from './documents.repository.js';
import { guessLanguage, type Language } from './language.js';
import { QuestionsRepository } from './questions.repository.js';

// Cuántos fragmentos se le pasan al modelo como contexto.
const TOP_K = 5;

/** Cuando no hay respuesta en los documentos, en el idioma de la pregunta. */
export const NOT_FOUND_ANSWERS: Record<Language, string> = {
  es: 'No encontré esa información en los documentos del negocio. Te recomiendo consultarlo directamente.',
  en: "I couldn't find that information in the business's documents. Please check with them directly.",
  pt: 'Não encontrei essa informação nos documentos do negócio. Recomendo consultar diretamente.',
};
export const NOT_FOUND_ANSWER = NOT_FOUND_ANSWERS.es;

/** Si el negocio cargó un contacto, el "no encontré" lo ofrece. */
const ASK_CONTACT: Record<Language, (contact: string) => string> = {
  es: (contact) =>
    `No encontré esa información en los documentos del negocio. Podés consultarlo por acá: ${contact}.`,
  en: (contact) =>
    `I couldn't find that information in the business's documents. You can ask them here: ${contact}.`,
  pt: (contact) =>
    `Não encontrei essa informação nos documentos do negócio. Você pode consultar por aqui: ${contact}.`,
};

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

/** Lo que va saliendo mientras se responde: texto, y al final el resultado. */
export type AnswerEvent =
  { type: 'delta'; text: string } | ({ type: 'done' } & Answer);

/**
 * RAG: buscar los fragmentos relevantes del negocio y que el modelo responda
 * solo con ellos, citando de dónde sacó cada cosa.
 */
@Injectable()
export class AnswerService {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly questions: QuestionsRepository,
    private readonly ai: AiProvider,
    private readonly billing: BillingService,
  ) {}

  private readonly logger = new Logger(AnswerService.name);

  /** La respuesta de a pedazos, para mostrarla mientras se escribe. */
  async *stream(
    businessId: string,
    question: string,
    source: QuestionSource,
  ): AsyncGenerator<AnswerEvent> {
    // Si ya usó las respuestas del mes de su plan, ni se llama a la IA.
    await this.billing.assertCanAnswer(businessId, source);
    let result: Answer;
    try {
      result = yield* this.generate(businessId, question);
    } catch (error) {
      // Se anota para que la falla se vea en el panel, y se sigue con el error.
      await this.questions
        .recordFailure({
          businessId,
          question,
          source,
          reason: error instanceof AiQuotaError ? 'quota' : 'error',
        })
        .catch((cause: unknown) => this.logger.error(cause));
      throw error;
    }
    await this.questions.record({
      businessId,
      question,
      answer: result.answer,
      found: result.found,
      source,
    });
    yield { type: 'done', ...result };
  }

  /** La respuesta entera de una vez. */
  async ask(
    businessId: string,
    question: string,
    source: QuestionSource,
  ): Promise<Answer> {
    for await (const event of this.stream(businessId, question, source)) {
      if (event.type === 'done') {
        const { type: _, ...answer } = event;
        return answer;
      }
    }
    throw new Error('El stream terminó sin respuesta');
  }

  private async *generate(
    businessId: string,
    question: string,
  ): AsyncGenerator<AnswerEvent, Answer> {
    // 1. La pregunta, convertida al mismo espacio de vectores que los fragmentos.
    const embedding = await this.ai.embedQuery(question);

    // 2. Los fragmentos más cercanos de ESTE negocio, si son lo bastante cercanos.
    const results = await this.documents.search(businessId, embedding, TOP_K);
    const relevant = results.filter((r) => r.distance <= this.ai.maxDistance);

    // Sin nada relevante ni se llama al modelo: ahorra plata y no inventa.
    if (relevant.length === 0)
      return yield* this.notFound(businessId, question);

    // 3. El modelo responde con esos fragmentos y dice cuáles usó.
    const context = relevant.map((r, i) => ({ ...r, ref: i + 1 }));
    const parsed = new CitationStream();
    for await (const chunk of this.ai.streamAnswer(question, context)) {
      const text = parsed.push(chunk);
      if (text) yield { type: 'delta', text };
    }
    const rest = parsed.end();
    if (rest) yield { type: 'delta', text: rest };
    if (!parsed.found) return yield* this.notFound(businessId, question);

    // Dos fragmentos de la misma página se muestran como una sola fuente.
    const cited = [...parsed.citations]
      .map((ref) => context.find((chunk) => chunk.ref === ref))
      .filter((chunk) => chunk !== undefined)
      .filter(
        (chunk, i, all) =>
          all.findIndex(
            (other) =>
              other.documentId === chunk.documentId &&
              other.page === chunk.page,
          ) === i,
      );

    return {
      found: true,
      answer: parsed.text,
      sources: cited.map((chunk) => ({
        documentId: chunk.documentId,
        documentName: chunk.documentName,
        page: chunk.page,
        excerpt: excerpt(chunk.content),
        score: Math.round((1 - chunk.distance) * 100) / 100,
      })),
    };
  }

  private async *notFound(
    businessId: string,
    question: string,
  ): AsyncGenerator<AnswerEvent, Answer> {
    const language = guessLanguage(question);
    const contact = await this.documents.businessContact(businessId);
    const answer = contact
      ? ASK_CONTACT[language](contact.replace(/[.\s]+$/, ''))
      : NOT_FOUND_ANSWERS[language];
    yield { type: 'delta', text: answer };
    return { found: false, answer, sources: [] };
  }
}

function excerpt(text: string, max = 240) {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}
