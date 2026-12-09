import { ApiError } from '@google/genai';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiQuotaError } from './ai.provider.js';
import { GeminiAiProvider } from './gemini-ai.provider.js';

type StreamRequest = { config?: { thinkingConfig?: unknown } };

/** Un proveedor con el cliente de Gemini reemplazado: no usa la red. */
function providerWith(
  generate: (request: StreamRequest) => Promise<unknown>,
  thinkingLevel: 'MINIMAL' | null = 'MINIMAL',
) {
  const provider = new GeminiAiProvider(
    'clave',
    'gemini-x',
    'embedding-x',
    thinkingLevel ?? undefined,
  );
  const spy = vi.fn(generate);
  (
    provider as unknown as {
      client: { models: { generateContentStream: typeof spy } };
    }
  ).client = { models: { generateContentStream: spy } };
  return { provider, spy };
}

async function* chunks(...texts: string[]) {
  for (const text of texts) yield { text };
}

async function collect(stream: AsyncIterable<string>) {
  let text = '';
  for await (const piece of stream) text += piece;
  return text;
}

const context = [
  {
    ref: 1,
    documentName: 'precios.pdf',
    page: 1,
    content: 'El corte sale $8.000.',
  },
];

describe('GeminiAiProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('si el modelo rechaza el nivel de pensamiento, responde igual sin él', async () => {
    const logged = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const { provider, spy } = providerWith((request) =>
      request.config?.thinkingConfig
        ? Promise.reject(
            new ApiError({
              status: 400,
              message: 'Thinking level not supported',
            }),
          )
        : Promise.resolve(chunks('Sale $8.000 ', '[1].')),
    );

    expect(await collect(provider.streamAnswer('¿Cuánto sale?', context))).toBe(
      'Sale $8.000 [1].',
    );
    expect(logged).toHaveBeenCalledOnce();

    // La próxima pregunta ya no manda el nivel que el modelo rechazó.
    await collect(provider.streamAnswer('¿Y el lavado?', context));
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[2][0].config?.thinkingConfig).toBeUndefined();
  });

  it('otros errores de Gemini no se esconden', async () => {
    const { provider, spy } = providerWith(() =>
      Promise.reject(new ApiError({ status: 503, message: 'Unavailable' })),
    );

    await expect(
      collect(provider.streamAnswer('¿Cuánto sale?', context)),
    ).rejects.toThrow('Unavailable');
    expect(spy).toHaveBeenCalledOnce();
  });

  it('sin nivel configurado usa el del modelo (no manda thinkingConfig)', async () => {
    const { provider, spy } = providerWith(
      () => Promise.resolve(chunks('Sale $8.000 [1].')),
      null,
    );

    await collect(provider.streamAnswer('¿Cuánto sale?', context));
    expect(spy.mock.calls[0][0].config?.thinkingConfig).toBeUndefined();
  });

  it('la cuota agotada (429) se convierte en AiQuotaError', async () => {
    const { provider } = providerWith(() =>
      Promise.reject(
        new ApiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }),
      ),
    );

    await expect(
      collect(provider.streamAnswer('¿Cuánto sale?', context)),
    ).rejects.toBeInstanceOf(AiQuotaError);
  });
});
