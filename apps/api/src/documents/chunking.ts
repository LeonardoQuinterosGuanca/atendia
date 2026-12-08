import type { PageText } from './text-extraction.js';

export interface TextChunk {
  page: number | null;
  content: string;
}

interface ChunkOptions {
  /** Largo máximo de un fragmento, en caracteres. */
  size: number;
  /** Cuánto texto del fragmento anterior se repite al principio del siguiente. */
  overlap: number;
}

const DEFAULTS: ChunkOptions = { size: 900, overlap: 150 };

/**
 * Parte cada página en fragmentos de hasta `size` caracteres, cortando entre
 * párrafos u oraciones cuando se puede. Los fragmentos se solapan un poco
 * para que una respuesta que cae justo en un corte no quede partida a la mitad.
 * Nunca mezcla páginas: así cada fragmento se puede citar con su página.
 */
export function chunkPages(
  pages: PageText[],
  options: Partial<ChunkOptions> = {},
): TextChunk[] {
  const { size, overlap } = { ...DEFAULTS, ...options };
  const result: TextChunk[] = [];

  for (const { page, text } of pages) {
    const clean = text
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + size, clean.length);
      if (end < clean.length) end = findBreak(clean, start, end, size);
      const content = clean.slice(start, end).trim();
      if (content) result.push({ page, content });
      if (end >= clean.length) break;
      // El próximo arranca `overlap` antes, al principio de una palabra.
      let next = Math.max(end - overlap, start + 1);
      while (next < end && !/\s/.test(clean[next - 1])) next++;
      start = next;
    }
  }
  return result;
}

/** El mejor lugar para cortar antes de `end`: párrafo, oración o espacio. */
function findBreak(text: string, start: number, end: number, size: number) {
  const window = text.slice(start, end);
  const minimum = Math.floor(size * 0.5); // no cortar fragmentos demasiado cortos
  for (const separator of ['\n\n', '\n', '. ', '? ', '! ', ' ']) {
    const at = window.lastIndexOf(separator);
    if (at >= minimum) return start + at + separator.length;
  }
  return end;
}
