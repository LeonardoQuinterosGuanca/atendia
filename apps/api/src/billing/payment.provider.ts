import type { SubscriptionStatus } from '../database/schema.js';

/**
 * El proveedor respondió con error. status es el código HTTP que devolvió
 * (4xx: rechazó los datos; 5xx o sin respuesta: problema de su lado).
 */
export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

/** Una suscripción como la ve el proveedor de pagos. */
export interface ProviderSubscription {
  id: string;
  status: SubscriptionStatus;
  /** El negocio (se manda al crearla y vuelve igual). */
  externalReference: string | null;
  /** Dónde paga el dueño. */
  checkoutUrl: string | null;
  /** Próximo cobro: hasta ahí está pago. */
  nextPaymentDate: Date | null;
}

export interface NewSubscription {
  businessId: string;
  payerEmail: string;
  reason: string;
  amount: number;
  /** Adónde vuelve el dueño después de pagar. */
  backUrl: string;
}

/** Lo que llega en un webhook, para verificar que lo mandó el proveedor. */
export interface WebhookSignature {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string;
}

/**
 * Cobros recurrentes. Los servicios dependen de esta clase y no de Mercado
 * Pago: los tests y el desarrollo usan un cobro simulado (como con la IA).
 */
export abstract class PaymentProvider {
  /** false si no se puede cobrar (producción sin credenciales). */
  abstract readonly available: boolean;
  abstract readonly name: string;
  abstract createSubscription(
    input: NewSubscription,
  ): Promise<ProviderSubscription>;
  abstract getSubscription(id: string): Promise<ProviderSubscription>;
  abstract cancelSubscription(id: string): Promise<void>;
  abstract verifyWebhook(input: WebhookSignature): boolean;
}

/** Mercado Pago escribe "canceled" en la doc y "cancelled" en el SDK. */
export function normalizeStatus(status: string): SubscriptionStatus {
  switch (status) {
    case 'authorized':
    case 'paused':
    case 'pending':
      return status;
    case 'canceled':
    case 'cancelled':
      return 'cancelled';
    default:
      return 'pending';
  }
}
