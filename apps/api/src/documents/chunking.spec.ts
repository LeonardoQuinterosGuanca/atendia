import { chunkPages } from './chunking.js';

describe('chunkPages', () => {
  it('un texto corto queda en un solo fragmento', () => {
    expect(
      chunkPages([{ page: 1, text: '  Hola,\r\n\r\n\r\nmundo.  ' }]),
    ).toEqual([{ page: 1, content: 'Hola,\n\nmundo.' }]);
  });

  it('corta entre oraciones, respeta el largo y solapa', () => {
    const sentences = Array.from(
      { length: 40 },
      (_, i) => `Esta es la oración número ${i}.`,
    );
    const chunks = chunkPages([{ page: null, text: sentences.join(' ') }], {
      size: 200,
      overlap: 40,
    });

    expect(chunks.length).toBeGreaterThan(4);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(200);
      expect(chunk.content.endsWith('.')).toBe(true);
    }
    // Todas las oraciones aparecen en algún fragmento.
    for (const sentence of sentences) {
      expect(chunks.some((c) => c.content.includes(sentence))).toBe(true);
    }
    // El final de uno se repite al principio del siguiente.
    const tail = chunks[0].content.slice(-20);
    expect(chunks[1].content).toContain(tail.trim().split(' ').at(-1));
  });

  it('no mezcla páginas y saltea las vacías', () => {
    const chunks = chunkPages([
      { page: 1, text: 'Precios' },
      { page: 2, text: '   ' },
      { page: 3, text: 'Horarios' },
    ]);
    expect(chunks).toEqual([
      { page: 1, content: 'Precios' },
      { page: 3, content: 'Horarios' },
    ]);
  });

  it('una palabra más larga que el fragmento no traba el loop', () => {
    const chunks = chunkPages([{ page: null, text: 'a'.repeat(500) }], {
      size: 200,
      overlap: 50,
    });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.content.length <= 200)).toBe(true);
  });
});
