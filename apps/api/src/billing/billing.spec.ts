import { createHmac } from 'node:crypto';
import type { Subscription } from './billing.repository.js';
import { isPro, monthStart } from './billing.service.js';
import { verifySignature } from './mercadopago.provider.js';
import { normalizeStatus } from './payment.provider.js';

const SECRET = 'secreto-de-prueba';
const sign = (manifest: string) =>
  createHmac('sha256', SECRET).update(manifest).digest('hex');

describe('firma de los webhooks de Mercado Pago', () => {
  it('acepta la firma calculada con id, request-id y ts', () => {
    const v1 = sign('id:123456;request-id:abc-1;ts:1704908010;');
    expect(
      verifySignature(SECRET, {
        signature: `ts=1704908010,v1=${v1}`,
        requestId: 'abc-1',
        dataId: '123456',
      }),
    ).toBe(true);
  });

  it('sin request-id esa parte no va en el manifiesto', () => {
    const v1 = sign('id:123456;ts:1704908010;');
    expect(
      verifySignature(SECRET, {
        signature: `ts=1704908010, v1=${v1}`,
        requestId: undefined,
        dataId: '123456',
      }),
    ).toBe(true);
  });

  it('rechaza otra suscripción, otro secreto o un header roto', () => {
    const v1 = sign('id:123456;request-id:abc-1;ts:1704908010;');
    const base = { requestId: 'abc-1', dataId: '123456' };
    const header = `ts=1704908010,v1=${v1}`;
    expect(
      verifySignature(SECRET, { ...base, dataId: '999', signature: header }),
    ).toBe(false);
    expect(verifySignature('otro', { ...base, signature: header })).toBe(false);
    expect(verifySignature(SECRET, { ...base, signature: undefined })).toBe(
      false,
    );
    expect(verifySignature(SECRET, { ...base, signature: `v1=${v1}` })).toBe(
      false,
    );
    expect(
      verifySignature(SECRET, { ...base, signature: 'ts=1,v1=corto' }),
    ).toBe(false);
  });
});

describe('plan del negocio', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const subscription = (
    status: Subscription['status'],
    paidUntil: string | null,
  ) =>
    ({
      status,
      paidUntil: paidUntil ? new Date(paidUntil) : null,
    }) as Subscription;

  it('es Pro con la suscripción autorizada', () => {
    expect(isPro(null, now)).toBe(false);
    expect(isPro(subscription('authorized', null), now)).toBe(true);
    expect(isPro(subscription('pending', null), now)).toBe(false);
  });

  it('al cancelar sigue siendo Pro hasta lo que pagó', () => {
    expect(isPro(subscription('cancelled', '2027-01-15'), now)).toBe(true);
    expect(isPro(subscription('paused', '2027-01-15'), now)).toBe(true);
    expect(isPro(subscription('cancelled', '2026-12-01'), now)).toBe(false);
    expect(isPro(subscription('cancelled', null), now)).toBe(false);
    // Se volvió a suscribir antes de que venciera: lo pagado se respeta.
    expect(isPro(subscription('pending', '2027-01-15'), now)).toBe(true);
  });

  it('las respuestas se cuentan desde el 1.º del mes', () => {
    expect(monthStart(now).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('entiende "canceled" y "cancelled"', () => {
    expect(normalizeStatus('canceled')).toBe('cancelled');
    expect(normalizeStatus('cancelled')).toBe('cancelled');
    expect(normalizeStatus('authorized')).toBe('authorized');
    expect(normalizeStatus('algo-nuevo')).toBe('pending');
  });
});
