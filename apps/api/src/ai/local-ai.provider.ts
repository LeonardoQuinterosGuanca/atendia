import { EMBEDDING_DIMENSIONS } from '../database/schema.js';
import {
  AiProvider,
  normalize,
  type ContextChunk,
  type GeneratedAnswer,
} from './ai.provider.js';

const STOPWORDS = new Set(
  'a al con de del el en es la las lo los me mi para por que se si su sus te tu un una y o cuanto cuanta cual como donde cuando hay tiene tienen sale'.split(
    ' ',
  ),
);

/** Palabras sin tildes ni mayúsculas, sin las que no aportan significado. */
export function terms(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9ñ]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

/** Hash FNV-1a: cada palabra cae siempre en la misma posición del vector. */
function bucket(word: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    hash ^= word.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % EMBEDDING_DIMENSIONS;
}

/**
 * Modelo local de prueba, sin IA ni red. Los "embeddings" cuentan palabras
 * (dos textos se parecen si comparten palabras) y la "respuesta" es la
 * oración del contexto que más palabras comparte con la pregunta. No entiende
 * sinónimos, pero ejercita el mismo camino que Gemini: pgvector, el filtro
 * por negocio, las citas y el caso "no lo sé".
 */
export class LocalAiProvider extends AiProvider {
  readonly name = 'local';
  // Con vectores de palabras, compartir aunque sea una ya acerca un poco.
  readonly maxDistance = 0.99;

  embedDocuments(texts: string[]) {
    return Promise.resolve(texts.map((text) => this.embed(text)));
  }

  embedQuery(text: string) {
    return Promise.resolve(this.embed(text));
  }

  answer(question: string, context: ContextChunk[]): Promise<GeneratedAnswer> {
    const wanted = new Set(terms(question));
    let best = { score: 0, sentence: '', ref: 0 };
    for (const chunk of context) {
      for (const sentence of chunk.content.split(/(?<=[.!?])\s+|\n+/)) {
        const score = terms(sentence).filter((t) => wanted.has(t)).length;
        if (score > best.score) best = { score, sentence, ref: chunk.ref };
      }
    }
    if (best.score === 0) {
      return Promise.resolve({ found: false, answer: '', citations: [] });
    }
    return Promise.resolve({
      found: true,
      answer: best.sentence.trim(),
      citations: [best.ref],
    });
  }

  private embed(text: string): number[] {
    const vector = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
    for (const word of terms(text)) vector[bucket(word)] += 1;
    return normalize(vector);
  }
}
