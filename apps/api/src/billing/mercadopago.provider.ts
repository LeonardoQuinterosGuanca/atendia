import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  normalizeStatus,
  PaymentProvider,
  PaymentProviderError,
  type NewSubscription,
  type ProviderSubscription,
  type WebhookSignature,
} from './payment.provider.js';

const API = 'https://api.mercadopago.com';

interface PreapprovalResponse {
  id: string;
  status: string;
  external_reference?: string | null;
  init_point?: string | null;
  next_payment_date?: string | null;
}

/**
 * Suscripciones de Mercado Pago sin plan asociado (/preapproval): se crea en
 * estado "pending" y el dueño la paga en init_point con el medio que quiera.
 */
export class MercadoPagoProvider extends PaymentProvider {
  readonly available = true;
  readonly name = 'mercadopago';

  constructor(
    private readonly accessToken: string,
    private readonly webhookSecret: string | undefined,
  ) {
    super();
  }

  async createSubscription(input: NewSubscription) {
    const body = {
      reason: input.reason,
      external_reference: input.businessId,
      payer_email: input.payerEmail,
      back_url: input.backUrl,
      status: 'pending',
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: input.amount,
        currency_id: 'ARS',
      },
    };
    return toSubscription(
      await this.request<PreapprovalResponse>('POST', '/preapproval', body),
    );
  }

  async getSubscription(id: string) {
    return toSubscription(
      await this.request<PreapprovalResponse>(
        'GET',
        `/preapproval/${encodeURIComponent(id)}`,
      ),
    );
  }

  async cancelSubscription(id: string) {
    await this.request('PUT', `/preapproval/${encodeURIComponent(id)}`, {
      status: 'canceled',
    });
  }

  /**
   * Firma de los webhooks: header x-signature "ts=...,v1=..." con v1 =
   * HMAC-SHA256 (hex) de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
   * con el secreto de la aplicación. Igual que el SDK oficial de Node.
   * Sin secreto configurado se acepta: el webhook solo dispara una consulta
   * a Mercado Pago, nunca cambia el estado con lo que trae.
   */
  verifyWebhook({ signature, requestId, dataId }: WebhookSignature) {
    if (!this.webhookSecret) return true;
    return verifySignature(this.webhookSecret, {
      signature,
      requestId,
      dataId,
    });
  }

  private async request<T>(method: string, path: string, body?: unknown) {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      // Sin respuesta: caído, sin red o más de 15 segundos.
      throw new PaymentProviderError(
        `Mercado Pago no respondió en ${method} ${path}: ${String(error)}`,
        null,
      );
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      throw new PaymentProviderError(
        `Mercado Pago respondió ${res.status} en ${method} ${path}: ${detail}`,
        res.status,
      );
    }
    return (await res.json()) as T;
  }
}

export function verifySignature(
  secret: string,
  { signature, requestId, dataId }: WebhookSignature,
): boolean {
  if (!signature) return false;
  const parts = new Map<string, string>();
  for (const part of signature.split(',')) {
    const at = part.indexOf('=');
    if (at > 0) {
      parts.set(
        part.slice(0, at).trim().toLowerCase(),
        part.slice(at + 1).trim(),
      );
    }
  }
  const ts = parts.get('ts');
  const v1 = parts.get('v1');
  if (!ts || !v1) return false;
  const manifest =
    (dataId ? `id:${dataId};` : '') +
    (requestId ? `request-id:${requestId};` : '') +
    `ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

function toSubscription(raw: PreapprovalResponse): ProviderSubscription {
  return {
    id: String(raw.id),
    status: normalizeStatus(raw.status),
    externalReference: raw.external_reference ?? null,
    checkoutUrl: raw.init_point ?? null,
    nextPaymentDate: raw.next_payment_date
      ? new Date(raw.next_payment_date)
      : null,
  };
}
