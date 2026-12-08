import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { DocumentProcessor } from './document.processor.js';

/** Encola documentos para procesar en segundo plano. */
export abstract class DocumentQueue {
  abstract readonly kind: 'bullmq' | 'inline';
  abstract enqueue(documentId: string): Promise<void>;
}

const QUEUE_NAME = 'documents';
const ATTEMPTS = 3;

/**
 * Cola real con BullMQ sobre Redis: si la API se reinicia los trabajos no se
 * pierden, los que fallan se reintentan con espera exponencial (2 s, 4 s...)
 * y el worker podría correr en otra máquina.
 */
export class BullDocumentQueue
  extends DocumentQueue
  implements OnApplicationShutdown
{
  readonly kind = 'bullmq';
  private readonly connection: Redis;
  private readonly queue: Queue;
  private readonly worker: Worker;

  constructor(redisUrl: string, processor: DocumentProcessor) {
    super();
    // BullMQ necesita maxRetriesPerRequest: null para sus comandos bloqueantes.
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.queue = new Queue(QUEUE_NAME, { connection: this.connection });
    this.worker = new Worker<{ documentId: string }>(
      QUEUE_NAME,
      (job) =>
        processor.process(job.data.documentId, {
          finalAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
        }),
      { connection: this.connection, concurrency: 2 },
    );
  }

  async enqueue(documentId: string) {
    await this.queue.add(
      'process',
      { documentId },
      {
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    );
  }

  async onApplicationShutdown() {
    // Primero el worker (termina el trabajo en curso), después la cola.
    await this.worker.close();
    await this.queue.close();
    await this.connection.quit();
  }
}

/**
 * Sin Redis: procesa en el mismo proceso, apenas termina el pedido HTTP. Sin
 * reintentos ni persistencia, pero alcanza para desarrollo y tests.
 */
@Injectable()
export class InlineDocumentQueue
  extends DocumentQueue
  implements OnApplicationShutdown
{
  readonly kind = 'inline';
  private readonly logger = new Logger(InlineDocumentQueue.name);
  private readonly running = new Set<Promise<void>>();

  constructor(private readonly processor: DocumentProcessor) {
    super();
  }

  enqueue(documentId: string) {
    const job = this.processor
      .process(documentId)
      .catch((error: unknown) => this.logger.error(error))
      .finally(() => this.running.delete(job));
    this.running.add(job);
    return Promise.resolve();
  }

  // Al apagar espera los que están en curso, para no cortarlos a la mitad.
  async onApplicationShutdown() {
    await Promise.all(this.running);
  }
}
