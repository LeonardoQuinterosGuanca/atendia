import { randomUUID } from 'node:crypto';
import type { SubscriptionStatus } from '../database/schema.js';
import {
  PaymentProvider,
  PaymentProviderError,
  type NewSubscription,
  type ProviderSubscription,
} from './payment.provider.js';

/**
 * Cobro simulado para desarrollo y tests: no hay red ni plata. El "checkout"
 * vuelve directo al panel y la suscripción queda autorizada, como si el
 * dueño hubiera pagado. Los tests pueden cambiar el estado con set().
 */
export class FakePaymentProvider extends PaymentProvider {
  readonly name = 'fake';
  private readonly subscriptions = new Map<string, ProviderSubscription>();

  constructor(readonly available = true) {
    super();
  }

  /** Para tests: el próximo createSubscription falla con ese código. */
  failNext(status: number | null) {
    this.nextFailure = status;
  }
  private nextFailure: number | null | undefined;

  createSubscription(input: NewSubscription) {
    if (this.nextFailure !== undefined) {
      const status = this.nextFailure;
      this.nextFailure = undefined;
      return Promise.reject(
        new PaymentProviderError(`Falla simulada (${status})`, status),
      );
    }
    const id = `fake-${randomUUID()}`;
    const url = new URL(input.backUrl);
    url.searchParams.set('preapproval_id', id);
    const subscription: ProviderSubscription = {
      id,
      status: 'authorized',
      externalReference: input.businessId,
      checkoutUrl: url.toString(),
      nextPaymentDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    };
    this.subscriptions.set(id, subscription);
    // Al crearla se devuelve "pending": se autoriza al "pagar".
    return Promise.resolve({ ...subscription, status: 'pending' as const });
  }

  getSubscription(id: string) {
    const subscription = this.subscriptions.get(id);
    if (!subscription) return Promise.reject(new Error(`No existe ${id}`));
    return Promise.resolve({ ...subscription });
  }

  cancelSubscription(id: string) {
    this.set(id, 'cancelled');
    return Promise.resolve();
  }

  verifyWebhook() {
    return true;
  }

  /** Para tests: lo que haría Mercado Pago (un pago que falla, etc.). */
  set(id: string, status: SubscriptionStatus, nextPaymentDate?: Date | null) {
    const subscription = this.subscriptions.get(id);
    if (!subscription) throw new Error(`No existe ${id}`);
    subscription.status = status;
    if (nextPaymentDate !== undefined) {
      subscription.nextPaymentDate = nextPaymentDate;
    }
  }
}
