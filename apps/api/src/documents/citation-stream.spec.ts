import { NOT_FOUND_MARKER } from '../ai/ai.provider.js';
import { CitationStream } from './citation-stream.js';

function run(chunks: string[]) {
  const stream = new CitationStream();
  const out = chunks.map((chunk) => stream.push(chunk)).join('') + stream.end();
  return { stream, out };
}

describe('CitationStream', () => {
  it('saca las citas del texto y las anota', () => {
    const { stream, out } = run([
      'El corte sale $8.000 [1]. Abrimos ',
      'a las 9 [2, 3].',
    ]);
    expect(out).toBe('El corte sale $8.000. Abrimos a las 9.');
    expect([...stream.citations]).toEqual([1, 2, 3]);
    expect(stream.found).toBe(true);
    expect(stream.text).toBe(out);
  });

  it('citas separadas por coma no dejan la coma suelta', () => {
    expect(run(['Sale $180.000 [1], [2].']).out).toBe('Sale $180.000.');
    expect(run(['Sale $180.000 [1]', ',', ' [2].']).out).toBe('Sale $180.000.');
    expect(run(['Cachi [1], Cafayate [2].']).out).toBe('Cachi, Cafayate.');
  });

  it('arma una cita que llega partida en varios pedazos', () => {
    const { stream, out } = run(['Sale $12.000 ', '[', '1', '].']);
    expect(out).toBe('Sale $12.000.');
    expect([...stream.citations]).toEqual([1]);
  });

  it('detecta la marca de no encontrado aunque llegue partida', () => {
    const { stream, out } = run(['NO_ENC', 'ONTRADO']);
    expect(out).toBe('');
    expect(stream.found).toBe(false);
  });

  it('una respuesta vacía cuenta como no encontrada', () => {
    expect(run(['  ']).stream.found).toBe(false);
    expect(run([NOT_FOUND_MARKER.slice(0, 3)]).stream.found).toBe(false);
  });

  it('un texto que empieza parecido a la marca se muestra igual', () => {
    const { out, stream } = run(['NO', ' abrimos los domingos [1].']);
    expect(out).toBe('NO abrimos los domingos.');
    expect(stream.found).toBe(true);
  });

  it('un corchete que no es cita se muestra al final', () => {
    expect(run(['Ver sección [', 'A]']).out).toBe('Ver sección [A]');
  });
});
