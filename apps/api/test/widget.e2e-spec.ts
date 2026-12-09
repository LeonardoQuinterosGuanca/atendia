import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'superagent';
import request from 'supertest';
import { AiProvider, AiQuotaError } from '../src/ai/ai.provider.js';
import { NOT_FOUND_ANSWER } from '../src/documents/answer.service.js';
import { BUSY_MESSAGE } from '../src/documents/sse.js';
import {
  bearer,
  createTestApp,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers.js';

const PRECIOS = `Corte de pelo: $8.000.
Corte con lavado: $12.000.`;

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Separa la respuesta de Server-Sent Events en eventos. */
function parseEvents(body: string): SseEvent[] {
  return body
    .split('\n\n')
    .filter(Boolean)
    .map((block) => ({
      event: /^event: (.*)$/m.exec(block)?.[1] ?? '',
      data: JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? '{}'),
    }));
}

/** supertest no junta el cuerpo de un text/event-stream por su cuenta. */
const collectText = (
  res: Response,
  callback: (error: Error | null, body: string) => void,
) => {
  // En el parser, res es la respuesta HTTP de Node (un stream).
  const stream = res as unknown as NodeJS.ReadableStream;
  let body = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => (body += chunk));
  stream.on('end', () => callback(null, body));
};

describe('Widget público y streaming (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  /** Un negocio con un documento ya procesado y su clave de widget. */
  async function businessWithDocument(name: string) {
    const owner = await signUp(app, name);
    const upload = await http()
      .post('/documents')
      .set(bearer(owner.accessToken))
      .attach('file', Buffer.from(PRECIOS), 'precios.txt')
      .expect(202);
    for (let i = 0; i < 100; i++) {
      const res = await http()
        .get(`/documents/${upload.body.id}`)
        .set(bearer(owner.accessToken));
      if (res.body.status === 'ready') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const settings = await http()
      .get('/widget/settings')
      .set(bearer(owner.accessToken))
      .expect(200);
    return { owner, key: settings.body.key as string, settings: settings.body };
  }

  const askWidget = (key: string, question: string) =>
    http()
      .post(`/public/widget/${key}/ask`)
      // Como lo manda un navegador desde la web del negocio.
      .set('Origin', 'https://peluqueria-norte.com')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ question })
      .buffer(true)
      .parse(collectText);

  it('cada negocio tiene su widget con clave, saludo y color', async () => {
    const { settings } = await businessWithDocument('Peluquería Norte');
    expect(settings).toMatchObject({
      businessName: 'Peluquería Norte',
      greeting: '¡Hola! ¿En qué te puedo ayudar?',
      color: '#8b5cf6',
    });
    expect(settings.key).toMatch(/^[a-f0-9]{32}$/);

    const config = await http()
      .get(`/public/widget/${settings.key}`)
      .set('Origin', 'https://peluqueria-norte.com')
      .expect(200);
    expect(config.body).toEqual({
      businessName: 'Peluquería Norte',
      greeting: '¡Hola! ¿En qué te puedo ayudar?',
      color: '#8b5cf6',
    });
    expect(config.headers['access-control-allow-origin']).toBe('*');
  });

  it('responde desde otra web, de a pedazos, y termina con las fuentes', async () => {
    const { key } = await businessWithDocument('Barbería Sur');
    const res = await askWidget(
      key,
      '¿Cuánto sale el corte con lavado?',
    ).expect(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['access-control-allow-origin']).toBe('*');

    const events = parseEvents(res.body as string);
    const deltas = events.filter((e) => e.event === 'delta');
    expect(deltas.length).toBeGreaterThan(1); // llegó en varios pedazos
    const text = deltas.map((e) => e.data.text).join('');
    expect(text).toContain('$12.000');
    expect(text).not.toContain('['); // las citas no se muestran como texto

    const done = events.at(-1);
    expect(done?.event).toBe('done');
    expect(done?.data).toMatchObject({ found: true, answer: text });
    expect(done?.data.sources).toEqual([
      expect.objectContaining({ documentName: 'precios.txt' }),
    ]);
  });

  it('guarda las preguntas: el panel ve cuáles quedaron sin respuesta', async () => {
    const { owner, key } = await businessWithDocument('Spa Calma');
    await askWidget(key, '¿Cuánto sale el corte con lavado?').expect(200);
    const sinRespuesta = await askWidget(key, '¿Aceptan tarjeta de crédito?');
    expect(parseEvents(sinRespuesta.body as string).at(-1)?.data).toEqual({
      found: false,
      answer: NOT_FOUND_ANSWER,
      sources: [],
    });

    const unanswered = await http()
      .get('/questions?found=false')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(unanswered.body).toEqual([
      expect.objectContaining({
        question: '¿Aceptan tarjeta de crédito?',
        found: false,
        source: 'widget',
      }),
    ]);
    const stats = await http()
      .get('/questions/stats')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(stats.body).toEqual({ total: 2, answered: 1, unanswered: 1 });
  });

  it('las estadísticas agrupan por día, por canal y las preguntas que se repiten', async () => {
    const { owner, key } = await businessWithDocument('Barbería Sur');
    await askWidget(key, '¿Cuánto sale el corte con lavado?').expect(200);
    await askWidget(key, '¿Hacen envíos?').expect(200);
    await askWidget(key, '  ¿hacen ENVÍOS?').expect(200);
    await http()
      .post('/ask')
      .set(bearer(owner.accessToken))
      .send({ question: '¿Tienen estacionamiento?' })
      .expect(200);

    const res = await http()
      .get('/stats?days=7&tzOffset=-180')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(res.body).toMatchObject({
      days: 7,
      total: 4,
      answered: 1,
      unanswered: 3,
      bySource: { widget: 3, panel: 0, api: 1 },
    });
    expect(res.body.daily).toHaveLength(7);
    expect(res.body.daily.at(-1)).toMatchObject({ total: 4, answered: 1 });
    // Las dos formas de preguntar por envíos cuentan como una, y va primero.
    expect(res.body.topUnanswered).toEqual([
      expect.objectContaining({ count: 2 }),
      expect.objectContaining({
        question: '¿Tienen estacionamiento?',
        count: 1,
      }),
    ]);
    expect(res.body.topUnanswered[0].question.toLowerCase()).toContain(
      'envíos',
    );

    await http()
      .get('/stats?days=5')
      .set(bearer(owner.accessToken))
      .expect(400);
  });

  it('el panel prueba el asistente con /ask/stream', async () => {
    const { owner } = await businessWithDocument('Óptica Clara');
    const res = await http()
      .post('/ask/stream')
      .set(bearer(owner.accessToken))
      .send({ question: '¿Cuánto sale el corte de pelo?' })
      .buffer(true)
      .parse(collectText)
      .expect(200);
    const done = parseEvents(res.body as string).at(-1);
    expect(done?.data).toMatchObject({ found: true });

    const list = await http()
      .get('/questions')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(list.body[0].source).toBe('panel');
  });

  it('si la IA se queda sin cuota, el visitante lo sabe y el panel lo muestra', async () => {
    const { owner, key } = await businessWithDocument('Florería Luna');
    vi.spyOn(app.get(AiProvider), 'embedQuery').mockRejectedValueOnce(
      new AiQuotaError('Gemini: cuota agotada (429).'),
    );

    const res = await askWidget(key, '¿Hacen ramos de novia?').expect(200);
    expect(parseEvents(res.body as string)).toEqual([
      { event: 'error', data: { message: BUSY_MESSAGE } },
    ]);

    const stats = await http()
      .get('/stats?days=7')
      .set(bearer(owner.accessToken))
      .expect(200);
    // No cuenta como pregunta sin respuesta: es una falla del servicio.
    expect(stats.body).toMatchObject({ total: 0, unanswered: 0 });
    expect(stats.body.failures).toEqual({
      total: 1,
      quota: 1,
      error: 0,
      recent: [
        expect.objectContaining({
          question: '¿Hacen ramos de novia?',
          reason: 'quota',
          source: 'widget',
        }),
      ],
    });
  });

  it('una clave inexistente o mal formada da 404', async () => {
    await http()
      .get(`/public/widget/${'0'.repeat(32)}`)
      .expect(404);
    await http().get('/public/widget/no-es-una-clave').expect(404);
    await http()
      .post(`/public/widget/${'0'.repeat(32)}/ask`)
      .send({ question: '¿Abren hoy?' })
      .expect(404);
  });

  it('el dueño cambia saludo y color; un empleado no (403)', async () => {
    const { owner, key } = await businessWithDocument('Florería Rosa');
    const updated = await http()
      .patch('/widget/settings')
      .set(bearer(owner.accessToken))
      .send({ greeting: '¡Bienvenida a Florería Rosa!', color: '#e11d48' })
      .expect(200);
    expect(updated.body).toMatchObject({
      key,
      greeting: '¡Bienvenida a Florería Rosa!',
      color: '#e11d48',
    });
    await http()
      .patch('/widget/settings')
      .set(bearer(owner.accessToken))
      .send({ color: 'rojo' })
      .expect(400);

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
    await http()
      .patch('/widget/settings')
      .set(bearer(login.body.accessToken))
      .send({ color: '#000000' })
      .expect(403);
  });

  it('regenerar la clave deja sin efecto la anterior', async () => {
    const { owner, key } = await businessWithDocument('Panadería Trigo');
    const rotated = await http()
      .post('/widget/settings/rotate-key')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(rotated.body.key).not.toBe(key);
    await http().get(`/public/widget/${key}`).expect(404);
    await http().get(`/public/widget/${rotated.body.key}`).expect(200);
  });

  it('el resto de la API sigue cerrado a otros sitios (CORS y CSRF)', async () => {
    const { owner } = await businessWithDocument('Ferretería Clavo');
    const res = await http()
      .post('/ask')
      .set(bearer(owner.accessToken))
      .set('Origin', 'https://sitio-malicioso.com')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ question: '¿Cuánto sale el corte?' })
      .expect(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('widget.js se puede cargar desde cualquier web', async () => {
    const res = await http()
      .get('/widget.js')
      .expect(200)
      .expect('Content-Type', /javascript/);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });
});
