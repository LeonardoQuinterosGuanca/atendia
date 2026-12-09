/** Un fragmento de documento que se le pasa al modelo como contexto. */
export interface ContextChunk {
  /** Número con el que el modelo lo cita: [1], [2]... */
  ref: number;
  documentName: string;
  page: number | null;
  content: string;
}

/**
 * Lo que el modelo contesta si el contexto no alcanza. Es una marca fija (y
 * no "no sé" en lenguaje natural) para poder detectarla sin ambigüedad.
 */
export const NOT_FOUND_MARKER = 'NO_ENCONTRADO';

/**
 * El proveedor rechazó el pedido por límite de uso (429): no es un error de la
 * app, así que al visitante se le dice que pruebe más tarde.
 */
export class AiQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiQuotaError';
  }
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
  /**
   * La respuesta en texto, de a pedazos a medida que se genera. Cita los
   * fragmentos con su número entre corchetes ("... $12.000 [1].") o devuelve
   * NOT_FOUND_MARKER si el contexto no alcanza.
   */
  abstract streamAnswer(
    question: string,
    context: ContextChunk[],
  ): AsyncIterable<string>;
}

/** Lleva un vector a largo 1, así producto punto y coseno coinciden. */
export function normalize(vector: number[]): number[] {
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}
