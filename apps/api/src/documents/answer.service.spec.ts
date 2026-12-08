import type { AiProvider } from '../ai/ai.provider.js';
import { AnswerService, NOT_FOUND_ANSWER } from './answer.service.js';
import type {
  DocumentsRepository,
  SearchResult,
} from './documents.repository.js';

const result = (content: string, distance: number): SearchResult => ({
  documentId: `doc-${content}`,
  documentName: `${content}.pdf`,
  page: 1,
  content,
  distance,
});

function setup(results: SearchResult[], citations: number[], found = true) {
  const ai = {
    maxDistance: 0.5,
    embedQuery: vi.fn().mockResolvedValue([1, 0]),
    answer: vi
      .fn()
      .mockResolvedValue({ found, answer: 'Respuesta', citations }),
  };
  const repository = { search: vi.fn().mockResolvedValue(results) };
  const service = new AnswerService(
    repository as unknown as DocumentsRepository,
    ai as unknown as AiProvider,
  );
  return { service, ai, repository };
}

describe('AnswerService', () => {
  it('busca solo en el negocio de quien pregunta', async () => {
    const { service, repository } = setup([], []);
    await service.ask('negocio-1', '¿Abren hoy?');
    expect(repository.search).toHaveBeenCalledWith('negocio-1', [1, 0], 5);
  });

  it('sin fragmentos cercanos no llama al modelo', async () => {
    const { service, ai } = setup([result('lejos', 0.9)], [1]);
    const answer = await service.ask('negocio-1', '¿Abren hoy?');
    expect(answer).toEqual({
      found: false,
      answer: NOT_FOUND_ANSWER,
      sources: [],
    });
    expect(ai.answer).not.toHaveBeenCalled();
  });

  it('pasa solo los relevantes y devuelve las fuentes citadas, sin repetir', async () => {
    const { service, ai } = setup(
      [result('a', 0.1), result('b', 0.3), result('c', 0.7)],
      [2, 2, 9],
    );
    const answer = await service.ask('negocio-1', '¿Precio?');

    const context = ai.answer.mock.calls[0][1] as { ref: number }[];
    expect(context.map((c) => c.ref)).toEqual([1, 2]);
    // La cita 9 no existe y la 2 está repetida: queda una sola fuente.
    expect(answer.sources).toEqual([
      {
        documentId: 'doc-b',
        documentName: 'b.pdf',
        page: 1,
        excerpt: 'b',
        score: 0.7,
      },
    ]);
  });

  it('si el modelo dice que no alcanza, responde que no sabe', async () => {
    const { service } = setup([result('a', 0.1)], [], false);
    const answer = await service.ask('negocio-1', '¿Precio?');
    expect(answer.found).toBe(false);
    expect(answer.answer).toBe(NOT_FOUND_ANSWER);
  });
});
