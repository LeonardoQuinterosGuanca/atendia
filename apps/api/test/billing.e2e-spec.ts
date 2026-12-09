import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { VISITOR_LIMIT_MESSAGE } from '../src/billing/billing.service.js';
import type { FakePaymentProvider } from '../src/billing/fake-payment.provider.js';
import { PaymentProvider } from '../src/billing/payment.provider.js';
import {
  bearer,
  createTestApp,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers.js';

// Límites chicos para poder llegar a ellos en el test.
process.env.FREE_DOCUMENTS = '1';
process.env.FREE_ANSWERS_PER_MONTH = '2';
process.env.PRO_DOCUMENTS = '3';
process.env.PRO_ANSWERS_PER_MONTH = '50';
process.env.PRO_PRICE_ARS = '15000';

describe('Plan Pro (e2e)', () => {
  let app: NestExpressApplication;
  let payments: FakePaymentProvider;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    payments = app.get(PaymentProvider) as FakePaymentProvider;
  });
  afterAll(async () => {
    await app.close();
  });

  const upload = (token: string, name: string) =>
    http()
      .post('/documents')
      .set(bearer(token))
      .attach('file', Buffer.from('Horario: lunes a viernes de 9 a 18.'), name);

  const ask = (token: string) =>
    http()
      .post('/ask')
      .set(bearer(token))
      .send({ question: '¿Qué horario tienen?' });

  /** Paga en el "checkout" simulado y vuelve al panel. */
  async function becomePro(token: string) {
    const { body } = await http()
      .post('/billing/subscribe')
      .set(bearer(token))
      .send({ email: 'Pagos@Ejemplo.com ' })
      .expect(200);
    const id = new URL(body.checkoutUrl as string).searchParams.get(
      'preapproval_id',
    )!;
    // Antes de sincronizar sigue en Gratis: la suscripción está pendiente.
    const before = await http().get('/billing').set(bearer(token)).expect(200);
    expect(before.body).toMatchObject({
      plan: 'free',
      subscription: { status: 'pending' },
    });
    const synced = await http()
      .post('/billing/sync')
      .set(bearer(token))
      .expect(200);
    expect(synced.body).toMatchObject({
      plan: 'pro',
      subscription: { status: 'authorized' },
    });
    return id;
  }

  it('el plan Gratis tiene límites y Pro los amplía', async () => {
    const { accessToken } = await signUp(app, 'Peluquería Norte');

    const { body } = await http()
      .get('/billing')
      .set(bearer(accessToken))
      .expect(200);
    expect(body).toMatchObject({
      plan: 'free',
      limits: { answersPerMonth: 2, documents: 1 },
      usage: { answers: 0, documents: 0 },
      pro: {
        priceArs: 15000,
        limits: { answersPerMonth: 50, documents: 3 },
        available: true,
      },
      subscription: null,
    });

    // Un documento entra; el segundo no.
    await upload(accessToken, 'horario.txt').expect(202);
    const blocked = await upload(accessToken, 'precios.txt').expect(402);
    expect(blocked.body.message).toContain('plan Gratis permite hasta 1');

    // Dos respuestas por mes; la tercera ni llama a la IA.
    await ask(accessToken).expect(200);
    await ask(accessToken).expect(200);
    const limit = await ask(accessToken).expect(402);
    expect(limit.body.message).toContain('2 respuestas de este mes');

    // Con Pro se puede seguir.
    await becomePro(accessToken);
    await upload(accessToken, 'precios.txt').expect(202);
    await ask(accessToken).expect(200);
    const after = await http()
      .get('/billing')
      .set(bearer(accessToken))
      .expect(200);
    expect(after.body).toMatchObject({
      plan: 'pro',
      usage: { answers: 3, documents: 2 },
    });
  });

  it('al visitante del widget no le habla de planes', async () => {
    const { accessToken } = await signUp(app, 'Óptica Clara');
    await upload(accessToken, 'horario.txt').expect(202);
    const settings = await http()
      .get('/widget/settings')
      .set(bearer(accessToken))
      .expect(200);
    await ask(accessToken).expect(200);
    await ask(accessToken).expect(200);

    const res = await http()
      .post(`/public/widget/${settings.body.key}/ask`)
      .set('Origin', 'https://optica.com')
      .send({ question: '¿Qué horario tienen?' })
      .buffer(true)
      .parse((r, done) => {
        let text = '';
        r.on('data', (chunk: Buffer) => (text += chunk.toString()));
        r.on('end', () => done(null, text));
      })
      .expect(200);
    expect(res.body).toContain('event: error');
    expect(res.body).toContain(
      JSON.stringify(VISITOR_LIMIT_MESSAGE).slice(1, -1),
    );
  });

  it('el webhook actualiza el estado y al cancelar sigue Pro hasta lo pagado', async () => {
    const { accessToken } = await signUp(app, 'Verdulería Sur');
    const id = await becomePro(accessToken);

    // Mercado Pago avisa que se pausó (un pago que falló).
    const paidUntil = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    payments.set(id, 'paused', paidUntil);
    await http()
      .post(
        `/billing/webhooks/mercadopago?data.id=${id}&type=subscription_preapproval`,
      )
      .send({ type: 'subscription_preapproval', data: { id } })
      .expect(200, { received: true });
    let state = await http().get('/billing').set(bearer(accessToken));
    expect(state.body).toMatchObject({
      plan: 'pro', // pagó hasta paidUntil
      subscription: { status: 'paused' },
    });

    // Otros avisos (pagos sueltos) se ignoran.
    await http()
      .post('/billing/webhooks/mercadopago?data.id=1&type=payment')
      .expect(200, { ignored: true });

    // Cancelar.
    await http().post('/billing/cancel').set(bearer(accessToken)).expect(200);
    state = await http().get('/billing').set(bearer(accessToken));
    expect(state.body.subscription.status).toBe('cancelled');

    // Mercado Pago confirma la baja: sigue Pro hasta lo pagado (que vuelva a
    // Gratis al vencer lo cubre el test unitario de isPro).
    payments.set(id, 'cancelled', null);
    await http()
      .post(
        `/billing/webhooks/mercadopago?data.id=${id}&type=subscription_preapproval`,
      )
      .expect(200);
    state = await http().get('/billing').set(bearer(accessToken));
    expect(state.body.plan).toBe('pro');
  });

  it('si Mercado Pago rechaza, el dueño ve un mensaje que se entiende', async () => {
    const { accessToken } = await signUp(app, 'Librería Oeste');
    const subscribe = () =>
      http()
        .post('/billing/subscribe')
        .set(bearer(accessToken))
        .send({ email: 'otra-cuenta@ejemplo.com' });

    payments.failNext(400);
    const rejected = await subscribe().expect(400);
    expect(rejected.body.message).toContain(
      'Revisá que el email sea el de tu cuenta',
    );

    payments.failNext(null); // sin respuesta (caído, timeout)
    const down = await subscribe().expect(502);
    expect(down.body.message).toContain(
      'No pudimos comunicarnos con Mercado Pago',
    );

    // Nada quedó guardado: sigue en Gratis y sin suscripción.
    const state = await http().get('/billing').set(bearer(accessToken));
    expect(state.body).toMatchObject({ plan: 'free', subscription: null });
  });

  it('solo el dueño contrata o cancela', async () => {
    const owner = await signUp(app, 'Ferretería Este');
    const email = uniqueEmail('empleado');
    await http()
      .post('/members')
      .set(bearer(owner.accessToken))
      .send({ name: 'Beto', email, password: PASSWORD })
      .expect(201);
    const login = await http()
      .post('/auth/token')
      .send({ email, password: PASSWORD })
      .expect(200);
    const member = login.body.accessToken as string;

    await http().get('/billing').set(bearer(member)).expect(200);
    await http()
      .post('/billing/subscribe')
      .set(bearer(member))
      .send({ email })
      .expect(403);
    await http().post('/billing/cancel').set(bearer(member)).expect(403);
    await http()
      .post('/billing/subscribe')
      .set(bearer(owner.accessToken))
      .send({ email: 'no-es-un-email' })
      .expect(400);
    await http().get('/billing').expect(401);
  });
});
