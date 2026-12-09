import { AiQuotaError, type AiProvider } from '../ai/ai.provider.js';
import type { BillingService } from '../billing/billing.service.js';
import { AnswerService, NOT_FOUND_ANSWER } from './answer.service.js';
import type {
  DocumentsRepository,
  SearchResult,
} from './documents.repository.js';
import type { QuestionsRepository } from './questions.repository.js';

const result = (content: string, distance: number): SearchResult => ({
  documentId: `doc-${content}`,
  documentName: `${content}.pdf`,
  page: 1,
  content,
  distance,
});

function setup(results: SearchResult[], chunks: string[]) {
  const ai = {
    maxDistance: 0.5,
    embedQuery: vi.fn().mockResolvedValue([1, 0]),
    streamAnswer: vi.fn(async function* () {
      for (const chunk of chunks) yield await Promise.resolve(chunk);
    }),
  };
  const documents = {
    search: vi.fn().mockResolvedValue(results),
    businessContact: vi.fn().mockResolvedValue(null),
  };
  const questions = {
    record: vi.fn().mockResolvedValue(undefined),
    recordFailure: vi.fn().mockResolvedValue(undefined),
  };
  const billing = { assertCanAnswer: vi.fn().mockResolvedValue(undefined) };
  const service = new AnswerService(
    documents as unknown as DocumentsRepository,
    questions as unknown as QuestionsRepository,
    ai as unknown as AiProvider,
    billing as unknown as BillingService,
  );
  return { service, ai, documents, questions };
}

describe('AnswerService', () => {
  it('busca solo en el negocio de quien pregunta', async () => {
    const { service, documents } = setup([], []);
    await service.ask('negocio-1', '¿Abren hoy?', 'api');
    expect(documents.search).toHaveBeenCalledWith('negocio-1', [1, 0], 5);
  });

  it('sin fragmentos cercanos no llama al modelo, y lo registra', async () => {
    const { service, ai, questions } = setup([result('lejos', 0.9)], []);
    const answer = await service.ask('negocio-1', '¿Abren hoy?', 'widget');
    expect(answer).toEqual({
      found: false,
      answer: NOT_FOUND_ANSWER,
      sources: [],
    });
    expect(ai.streamAnswer).not.toHaveBeenCalled();
    expect(questions.record).toHaveBeenCalledWith({
      businessId: 'negocio-1',
      question: '¿Abren hoy?',
      answer: NOT_FOUND_ANSWER,
      found: false,
      source: 'widget',
    });
  });

  it('transmite el texto sin citas y termina con las fuentes citadas', async () => {
    const { service, ai } = setup(
      [result('a', 0.1), result('b', 0.3), result('c', 0.7)],
      ['El corte ', 'sale $8.000 [', '2]. Y algo más [2, 9].'],
    );
    const events = [];
    for await (const event of service.stream(
      'negocio-1',
      '¿Precio?',
      'panel',
    )) {
      events.push(event);
    }

    const [[, context]] = ai.streamAnswer.mock.calls as unknown as [
      [string, { ref: number }[]],
    ];
    expect(context.map((c) => c.ref)).toEqual([1, 2]); // el lejano no va
    const text = events
      .filter((e) => e.type === 'delta')
      .map((e) => e.text)
      .join('');
    expect(text).toBe('El corte sale $8.000. Y algo más.');
    // La cita 9 no existe y la 2 está repetida: queda una sola fuente.
    expect(events.at(-1)).toEqual({
      type: 'done',
      found: true,
      answer: text,
      sources: [
        {
          documentId: 'doc-b',
          documentName: 'b.pdf',
          page: 1,
          excerpt: 'b',
          score: 0.7,
        },
      ],
    });
  });

  it('si el modelo dice que no alcanza, responde que no sabe', async () => {
    const { service } = setup([result('a', 0.1)], ['NO_ENCONTRADO']);
    const answer = await service.ask('negocio-1', '¿Precio?', 'api');
    expect(answer.found).toBe(false);
    expect(answer.answer).toBe(NOT_FOUND_ANSWER);
  });

  it('si el negocio cargó un contacto, el "no sé" lo ofrece en el idioma de la pregunta', async () => {
    const { service, documents } = setup([], []);
    documents.businessContact.mockResolvedValue('WhatsApp +54 9 387 600-0000');
    const es = await service.ask('negocio-1', '¿Pasan por el hotel?', 'api');
    expect(es.answer).toBe(
      'No encontré esa información en los documentos del negocio. Podés consultarlo por acá: WhatsApp +54 9 387 600-0000.',
    );
    const en = await service.ask(
      'negocio-1',
      'Do you pick us up at the hotel?',
      'api',
    );
    expect(en.answer).toMatch(
      /You can ask them here: WhatsApp \+54 9 387 600-0000\.$/,
    );
  });

  it('dos fragmentos de la misma página son una sola fuente', async () => {
    const same = (content: string, distance: number): SearchResult => ({
      ...result(content, distance),
      documentId: 'doc-1',
    });
    const { service } = setup(
      [same('a', 0.1), same('b', 0.2)],
      ['Sale $5 [1], [2].'],
    );
    const answer = await service.ask('negocio-1', '¿Precio?', 'api');
    expect(answer.answer).toBe('Sale $5.');
    expect(answer.sources).toHaveLength(1);
  });

  it('si el modelo falla, anota la falla con su motivo y sigue con el error', async () => {
    const { service, ai, questions } = setup([result('cerca', 0.1)], []);
    ai.embedQuery.mockRejectedValueOnce(new AiQuotaError('429'));
    await expect(
      service.ask('negocio-1', '¿Abren hoy?', 'widget'),
    ).rejects.toBeInstanceOf(AiQuotaError);
    expect(questions.recordFailure).toHaveBeenCalledWith({
      businessId: 'negocio-1',
      question: '¿Abren hoy?',
      source: 'widget',
      reason: 'quota',
    });
    expect(questions.record).not.toHaveBeenCalled();

    ai.embedQuery.mockRejectedValueOnce(new Error('se cayó la red'));
    await expect(
      service.ask('negocio-1', '¿Y mañana?', 'panel'),
    ).rejects.toThrow('se cayó la red');
    expect(questions.recordFailure).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'error', source: 'panel' }),
    );
  });
});
