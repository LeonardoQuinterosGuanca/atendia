import type { Request, Response } from 'express';
import { Logger } from '@nestjs/common';
import { AiQuotaError } from '../ai/ai.provider.js';
import { PlanLimitError } from '../billing/plan-limit.error.js';
import {
  reportError,
  reportWarning,
} from '../observability/error-reporting.js';
import type { AnswerEvent } from './answer.service.js';

const logger = new Logger('SSE');

export const BUSY_MESSAGE =
  'El asistente recibió muchas consultas y está en pausa. Probá de nuevo en un rato.';

/**
 * Manda la respuesta como Server-Sent Events: cada pedazo de texto llega al
 * navegador apenas se genera. Formato:
 *
 *   event: delta
 *   data: {"text":"El corte sale "}
 *
 *   event: done
 *   data: {"found":true,"answer":"...","sources":[...]}
 */
export async function sendEvents(
  req: Request,
  res: Response,
  events: AsyncGenerator<AnswerEvent>,
) {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Para que un proxy (Nginx, Render) no junte los pedazos.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  // Si el cliente cierra el chat, se deja de generar (y de gastar).
  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    for await (const event of events) {
      if (closed) {
        await events.return(undefined);
        break;
      }
      if (event.type === 'delta') send('delta', { text: event.text });
      else {
        const { type: _, ...answer } = event;
        send('done', answer);
      }
    }
  } catch (error) {
    if (error instanceof PlanLimitError) {
      send('error', { message: error.message });
    } else if (error instanceof AiQuotaError) {
      logger.warn(error.message.slice(0, 300));
      reportWarning('Cuota de la IA agotada');
      send('error', { message: BUSY_MESSAGE });
    } else {
      logger.error(error);
      reportError(error);
      send('error', { message: 'No se pudo generar la respuesta.' });
    }
  } finally {
    res.end();
  }
}
