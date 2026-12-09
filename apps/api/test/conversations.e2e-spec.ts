import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { WebSocket } from 'ws';
import {
  HANDOFF_MESSAGE,
  RELEASE_MESSAGE,
} from '../src/conversations/conversations.service.js';
import { CLOSE_INVALID_TICKET } from '../src/conversations/realtime.gateway.js';
import {
  bearer,
  createTestApp,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers.js';

type Event = Record<string, any>;

/** Un cliente WebSocket que junta lo que recibe, para esperar eventos. */
async function connect(url: string) {
  const socket = new WebSocket(url);
  const events: Event[] = [];
  socket.on('message', (data) =>
    events.push(JSON.parse((data as Buffer).toString())),
  );
  const closed = new Promise<number>((resolve) =>
    socket.on('close', (code) => resolve(code)),
  );
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  /** Espera un evento que cumpla la condición (ya llegado o por llegar). */
  async function next(match: (event: Event) => boolean, timeout = 3000) {
    const start = Date.now();
    for (;;) {
      const found = events.find(match);
      if (found) {
        events.splice(events.indexOf(found), 1);
        return found;
      }
      if (Date.now() - start > timeout) {
        throw new Error(
          `No llegó el evento. Llegaron: ${JSON.stringify(events)}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  return { socket, events, next, closed };
}

describe('Conversaciones en vivo (e2e)', () => {
  let app: NestExpressApplication;
  let wsBase: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    wsBase = `ws://127.0.0.1:${port}/ws`;
  });
  afterAll(async () => {
    await app.close();
  });

  async function business(name: string) {
    const owner = await signUp(app, name);
    const upload = await http()
      .post('/documents')
      .set(bearer(owner.accessToken))
      .attach(
        'file',
        Buffer.from('Horario: lunes a viernes de 9 a 18.'),
        'horario.txt',
      )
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
    return { owner, key: settings.body.key as string };
  }

  async function member(ownerToken: string) {
    const email = uniqueEmail('empleado');
    await http()
      .post('/members')
      .set(bearer(ownerToken))
      .send({ name: 'Beto Empleado', email, password: PASSWORD })
      .expect(201);
    const res = await http()
      .post('/auth/token')
      .send({ email, password: PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  /** Como lo manda el widget desde la web del negocio. */
  const widget = (method: 'get' | 'post', key: string, path: string) =>
    http()
      [method](`/public/widget/${key}/conversations${path}`)
      .set('Origin', 'https://peluqueria-norte.com')
      .set('Sec-Fetch-Site', 'cross-site');

  it('el visitante pide una persona, el panel la toma en vivo y le responde', async () => {
    const { owner, key } = await business('Peluquería Norte');

    // El panel abre su socket.
    const panelTicket = await http()
      .post('/realtime/ticket')
      .set(bearer(owner.accessToken))
      .expect(200);
    const panel = await connect(`${wsBase}?ticket=${panelTicket.body.ticket}`);
    await panel.next((e) => e.type === 'ready');

    // El visitante empieza a chatear: responde el asistente, en streaming.
    const started = await widget('post', key, '').expect(201);
    const { id, token } = started.body as { id: string; token: string };
    const answer = await widget('post', key, `/${id}/messages`)
      .set('X-Visitor-Token', token)
      .send({ text: '¿Qué horario tienen?' })
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);
    expect(answer.text).toContain('event: done');

    // El panel vio la pregunta y la respuesta en vivo.
    await panel.next(
      (e) => e.type === 'message' && e.message.role === 'visitor',
    );
    await panel.next((e) => e.type === 'message' && e.message.role === 'bot');

    // El visitante abre su socket y pide una persona.
    const visitorTicket = await widget('post', key, `/${id}/ticket`)
      .set('X-Visitor-Token', token)
      .expect(200);
    const visitor = await connect(
      `${wsBase}?ticket=${visitorTicket.body.ticket}`,
    );
    await visitor.next((e) => e.type === 'ready');
    await widget('post', key, `/${id}/handoff`)
      .set('X-Visitor-Token', token)
      .expect(200, { status: 'waiting' });
    await visitor.next(
      (e) => e.type === 'message' && e.message.text === HANDOFF_MESSAGE,
    );
    const waiting = await panel.next(
      (e) => e.type === 'conversation' && e.conversation.status === 'waiting',
    );
    expect(waiting.conversation.id).toBe(id);

    // La lista del panel la muestra primero.
    const list = await http()
      .get('/conversations')
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(list.body[0]).toMatchObject({ id, status: 'waiting' });

    // Una persona responde: la toma y el visitante lo ve al instante.
    await http()
      .post(`/conversations/${id}/messages`)
      .set(bearer(owner.accessToken))
      .send({ text: 'Hola, soy Ana. ¿En qué te ayudo?' })
      .expect(201);
    const status = await visitor.next(
      (e) => e.type === 'status' && e.status === 'human',
    );
    expect(status.agentName).toBe('Ana Dueña');
    const reply = await visitor.next(
      (e) => e.type === 'message' && e.message.role === 'agent',
    );
    expect(reply.message).toMatchObject({
      text: 'Hola, soy Ana. ¿En qué te ayudo?',
      authorName: 'Ana Dueña',
    });

    // Mientras la atiende una persona, el asistente no contesta.
    await widget('post', key, `/${id}/messages`)
      .set('X-Visitor-Token', token)
      .send({ text: 'Quería un turno para el sábado' })
      .expect(202, { status: 'human' });
    await panel.next(
      (e) =>
        e.type === 'message' &&
        e.message.text === 'Quería un turno para el sábado',
    );

    // Otra persona del equipo no puede tomarla encima.
    const other = await member(owner.accessToken);
    const conflict = await http()
      .post(`/conversations/${id}/take`)
      .set(bearer(other))
      .expect(409);
    expect(conflict.body.message).toContain('Ana Dueña');

    // Se la devuelve al asistente.
    await http()
      .post(`/conversations/${id}/release`)
      .set(bearer(owner.accessToken))
      .expect(200);
    await visitor.next(
      (e) => e.type === 'message' && e.message.text === RELEASE_MESSAGE,
    );
    await visitor.next((e) => e.type === 'status' && e.status === 'bot');

    // Al recargar la página, el visitante recupera toda la conversación.
    const history = await widget('get', key, `/${id}`)
      .set('X-Visitor-Token', token)
      .expect(200);
    expect(history.body.status).toBe('bot');
    expect(history.body.messages.map((m: { role: string }) => m.role)).toEqual([
      'visitor',
      'bot',
      'system',
      'system',
      'agent',
      'visitor',
      'system',
    ]);

    panel.socket.close();
    visitor.socket.close();
  });

  it('sin el token del visitante, o desde otro negocio, la conversación no existe', async () => {
    const a = await business('Negocio A');
    const b = await business('Negocio B');
    const { body } = await widget('post', a.key, '').expect(201);

    await widget('get', a.key, `/${body.id}`).expect(401);
    await widget('get', a.key, `/${body.id}`)
      .set('X-Visitor-Token', 'token-falso')
      .expect(404);
    // Con la clave de otro negocio, aunque el token sea el correcto.
    await widget('get', b.key, `/${body.id}`)
      .set('X-Visitor-Token', body.token)
      .expect(404);
    // El panel de otro negocio tampoco la ve.
    await http()
      .get(`/conversations/${body.id}`)
      .set(bearer(b.owner.accessToken))
      .expect(404);
    await http()
      .post(`/conversations/${body.id}/take`)
      .set(bearer(b.owner.accessToken))
      .expect(404);
  });

  it('el WebSocket rechaza tickets inválidos y los usados', async () => {
    const { owner } = await business('Óptica Clara');
    const bad = await connect(`${wsBase}?ticket=inventado`);
    expect(await bad.closed).toBe(CLOSE_INVALID_TICKET);

    const { body } = await http()
      .post('/realtime/ticket')
      .set(bearer(owner.accessToken))
      .expect(200);
    const first = await connect(`${wsBase}?ticket=${body.ticket}`);
    await first.next((e) => e.type === 'ready');
    const reused = await connect(`${wsBase}?ticket=${body.ticket}`);
    expect(await reused.closed).toBe(CLOSE_INVALID_TICKET);
    first.socket.close();

    // Sin sesión no hay ticket.
    await http().post('/realtime/ticket').expect(401);
  });
});
