/** Un fragmento de documento que se le pasa al modelo como contexto. */
export interface ContextChunk {
  /** Número con el que el modelo lo cita: [1], [2]... */
  ref: number;
  documentName: string;
  page: number | null;
  content: string;
}

export interface GeneratedAnswer {
  /** false si el contexto no alcanzaba para responder. */
  found: boolean;
  answer: string;
  /** Las refs de los fragmentos que usó. */
  citations: number[];
}

/**
 * Lo que la app necesita de un modelo de IA. Hay dos implementaciones:
 * Gemini, y una local de prueba para tests y para correr sin clave.
 */
export abstract class AiProvider {
  abstract readonly name: string;
  /**
   * Distancia coseno máxima (0 = idénticos, 1 = nada que ver) para que un
   * fragmento cuente como relevante. Depende de cómo se calculan los vectores.
   */
  abstract readonly maxDistance: number;
  /** Un vector normalizado por texto, en el mismo orden. */
  abstract embedDocuments(texts: string[]): Promise<number[][]>;
  abstract embedQuery(text: string): Promise<number[]>;
  abstract answer(
    question: string,
    context: ContextChunk[],
  ): Promise<GeneratedAnswer>;
}

/** Lleva un vector a largo 1, así producto punto y coseno coinciden. */
export function normalize(vector: number[]): number[] {
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}
