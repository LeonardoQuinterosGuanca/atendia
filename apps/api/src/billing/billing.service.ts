import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { QuestionSource } from '../database/schema.js';
import type { User } from '../users/user.js';
import { BillingRepository, type Subscription } from './billing.repository.js';
import { PaymentProvider, PaymentProviderError } from './payment.provider.js';
import { PlanLimitError } from './plan-limit.error.js';

export type Plan = 'free' | 'pro';

export const VISITOR_LIMIT_MESSAGE =
  'El asistente no puede responder en este momento. Tocá "Hablar con una persona" y te responde alguien del equipo.';

/** Las respuestas se cuentan por mes calendario (UTC). */
export const monthStart = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/**
 * Pro mientras la suscripción esté autorizada. Si se pausa, se cancela o se
 * vuelve a suscribir, sigue siendo Pro hasta el final de lo que ya pagó
 * (paidUntil solo lo adelanta una suscripción autorizada).
 */
export function isPro(subscription: Subscription | null, now = new Date()) {
  if (!subscription) return false;
  if (subscription.status === 'authorized') return true;
  return subscription.paidUntil !== null && subscription.paidUntil > now;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly repository: BillingRepository,
    private readonly provider: PaymentProvider,
    private readonly config: ConfigService<Env, true>,
  ) {}

  limits(plan: Plan) {
    return plan === 'pro'
      ? {
          answersPerMonth: this.config.get('PRO_ANSWERS_PER_MONTH'),
          documents: this.config.get('PRO_DOCUMENTS'),
        }
      : {
          answersPerMonth: this.config.get('FREE_ANSWERS_PER_MONTH'),
          documents: this.config.get('FREE_DOCUMENTS'),
        };
  }

  async plan(businessId: string): Promise<Plan> {
    return isPro(await this.repository.find(businessId)) ? 'pro' : 'free';
  }

  /** Lo que muestra la pantalla Plan del panel. */
  async overview(businessId: string) {
    const subscription = await this.repository.find(businessId);
    const plan: Plan = isPro(subscription) ? 'pro' : 'free';
    const [answers, documents] = await Promise.all([
      this.repository.answersSince(businessId, monthStart()),
      this.repository.documentCount(businessId),
    ]);
    return {
      plan,
      limits: this.limits(plan),
      usage: { answers, documents },
      pro: {
        priceArs: this.config.get('PRO_PRICE_ARS'),
        limits: this.limits('pro'),
        available: this.provider.available,
      },
      subscription: subscription && {
        status: subscription.status,
        paidUntil: subscription.paidUntil,
      },
    };
  }

  /** Antes de cada respuesta: si ya usó las del mes, no se llama a la IA. */
  async assertCanAnswer(businessId: string, source: QuestionSource) {
    const plan = await this.plan(businessId);
    const { answersPerMonth } = this.limits(plan);
    const used = await this.repository.answersSince(businessId, monthStart());
    if (used < answersPerMonth) return;
    throw new PlanLimitError(
      source === 'widget'
        ? VISITOR_LIMIT_MESSAGE
        : plan === 'pro'
          ? `Llegaste a las ${answersPerMonth} respuestas de este mes del plan Pro. Se renuevan el 1.º del mes que viene.`
          : `Llegaste a las ${answersPerMonth} respuestas de este mes del plan Gratis. Pasá a Pro desde la sección Plan para seguir respondiendo.`,
    );
  }

  async assertCanAddDocument(businessId: string) {
    const plan = await this.plan(businessId);
    const { documents } = this.limits(plan);
    if ((await this.repository.documentCount(businessId)) < documents) return;
    throw new PlanLimitError(
      plan === 'pro'
        ? `El plan Pro permite hasta ${documents} documentos. Borrá alguno para subir otro.`
        : `El plan Gratis permite hasta ${documents} documentos. Pasá a Pro desde la sección Plan o borrá alguno.`,
    );
  }

  /** Crea la suscripción y devuelve dónde pagarla. */
  async subscribe(user: User, payerEmail: string) {
    if (!this.provider.available) {
      throw new ServiceUnavailableException(
        'Los pagos todavía no están habilitados.',
      );
    }
    const current = await this.repository.find(user.businessId);
    if (current?.status === 'authorized') {
      throw new ConflictException('Ya tenés el plan Pro.');
    }
    const created = await this.provider
      .createSubscription({
        businessId: user.businessId,
        payerEmail,
        reason: 'Atendía Pro',
        amount: this.config.get('PRO_PRICE_ARS'),
        backUrl: this.backUrl(),
      })
      .catch((error: unknown) => {
        throw this.toHttpError(error);
      });
    await this.repository.replace({
      businessId: user.businessId,
      provider: this.provider.name,
      externalId: created.id,
      status: created.status,
      checkoutUrl: created.checkoutUrl,
    });
    return { checkoutUrl: created.checkoutUrl };
  }

  /** Trae el estado real del proveedor (al volver del pago, o a pedido). */
  async sync(businessId: string) {
    const subscription = await this.repository.find(businessId);
    if (subscription) await this.refresh(subscription);
    return this.overview(businessId);
  }

  /**
   * Webhook: solo dice "algo cambió en tal suscripción". El estado se le
   * pregunta al proveedor; lo que trae el webhook no se usa.
   */
  async syncExternal(externalId: string) {
    const subscription = await this.repository.findByExternalId(externalId);
    if (!subscription) {
      this.logger.warn(`Webhook de una suscripción desconocida: ${externalId}`);
      return;
    }
    await this.refresh(subscription);
  }

  async cancel(businessId: string) {
    const subscription = await this.repository.find(businessId);
    if (subscription && subscription.status !== 'cancelled') {
      await this.provider.cancelSubscription(subscription.externalId);
      await this.repository.update(businessId, { status: 'cancelled' });
    }
    return this.overview(businessId);
  }

  /**
   * Lo que ve el dueño cuando el proveedor falla. Mercado Pago responde a
   * casi todo con un 400 genérico ("User bad request"); en la práctica es
   * casi siempre un email que no es el de una cuenta de Mercado Pago.
   */
  private toHttpError(error: unknown) {
    if (!(error instanceof PaymentProviderError)) return error;
    this.logger.warn(error.message);
    if (error.status !== null && error.status >= 400 && error.status < 500) {
      return new BadRequestException(
        'Mercado Pago rechazó la suscripción. Revisá que el email sea el de tu cuenta de Mercado Pago.',
      );
    }
    return new BadGatewayException(
      'No pudimos comunicarnos con Mercado Pago. Probá de nuevo en un rato.',
    );
  }

  private async refresh(subscription: Subscription) {
    const remote = await this.provider.getSubscription(subscription.externalId);
    await this.repository.update(subscription.businessId, {
      status: remote.status,
      // Solo una suscripción autorizada adelanta la fecha hasta la que está
      // pago; una pendiente que se cancela nunca llegó a pagar nada.
      ...(remote.status === 'authorized' && remote.nextPaymentDate
        ? { paidUntil: remote.nextPaymentDate }
        : {}),
    });
  }

  private backUrl() {
    const panel =
      this.config.get('PANEL_URL', { infer: true }) ??
      (this.config.get('RENDER_EXTERNAL_URL', { infer: true })
        ? `${this.config.get('RENDER_EXTERNAL_URL', { infer: true })}/panel`
        : 'http://localhost:3001/panel');
    return `${panel.replace(/\/$/, '')}/plan/`;
  }
}
