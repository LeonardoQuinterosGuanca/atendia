import type { NestExpressApplication } from '@nestjs/platform-express';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import request from 'supertest';
import { NOT_FOUND_ANSWER } from '../src/documents/answer.service.js';
import {
  bearer,
  createTestApp,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers.js';

const PRECIOS = `Lista de precios
Corte de pelo: $8.000.
Corte con lavado: $12.000.
Peinado para eventos: $3.500.`;

const HORARIOS = `# Horarios
Abrimos de lunes a viernes de 9 a 19 hs. Los sábados abrimos de 9 a 13 hs.
Domingos y feriados cerrado.`;

/** Un PDF de verdad, con una página por texto. */
async function makePdf(pages: string[]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const text of pages) {
    const page = pdf.addPage();
    if (text) page.drawText(text, { x: 50, y: 700, size: 12, font });
  }
  return Buffer.from(await pdf.save());
}

describe('Documentos y preguntas con RAG (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.MAX_UPLOAD_MB = '0.05'; // ~50 KB, para probar el límite
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
    delete process.env.MAX_UPLOAD_MB;
  });

  const upload = (token: string, name: string, content: string | Buffer) =>
    http()
      .post('/documents')
      .set(bearer(token))
      .attach('file', Buffer.from(content), name);

  /** El procesamiento es asíncrono: se consulta hasta que termina. */
  async function waitProcessed(token: string, id: string) {
    for (let i = 0; i < 100; i++) {
      const res = await http()
        .get(`/documents/${id}`)
        .set(bearer(token))
        .expect(200);
      if (res.body.status === 'ready' || res.body.status === 'failed') {
        return res.body;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`El documento ${id} no terminó de procesarse`);
  }

  async function uploadReady(token: string, name: string, content: string) {
    const res = await upload(token, name, content).expect(202);
    expect(res.body).toMatchObject({ name, status: 'pending' });
    expect(res.body).not.toHaveProperty('file');
    const document = await waitProcessed(token, res.body.id);
    expect(document.status).toBe('ready');
    return document;
  }

  const ask = (token: string, question: string) =>
    http().post('/ask').set(bearer(token)).send({ question }).expect(200);

  it('sube documentos, los procesa y responde citando la fuente', async () => {
    const { accessToken } = await signUp(app, 'Peluquería Norte');
    const precios = await uploadReady(accessToken, 'precios.txt', PRECIOS);
    await uploadReady(accessToken, 'horarios.md', HORARIOS);
    expect(precios.chunkCount).toBeGreaterThan(0);

    const corte = await ask(accessToken, '¿Cuánto sale el corte con lavado?');
    expect(corte.body.found).toBe(true);
    expect(corte.body.answer).toContain('$12.000');
    expect(corte.body.sources[0]).toMatchObject({
      documentId: precios.id,
      documentName: 'precios.txt',
      page: null,
    });

    const sabados = await ask(accessToken, '¿Abren los sábados?');
    expect(sabados.body.answer).toContain('9 a 13');
    expect(sabados.body.sources[0].documentName).toBe('horarios.md');

    const list = await http()
      .get('/documents')
      .set(bearer(accessToken))
      .expect(200);
    expect(list.body.map((d: { name: string }) => d.name).sort()).toEqual([
      'horarios.md',
      'precios.txt',
    ]);
  });

  it('si no está en los documentos, dice que no sabe (y no inventa)', async () => {
    const { accessToken } = await signUp(app, 'Pizzería Roma');
    await uploadReady(accessToken, 'precios.txt', PRECIOS);

    const res = await ask(accessToken, '¿Hacen envíos a domicilio?');
    expect(res.body).toEqual({
      found: false,
      answer: NOT_FOUND_ANSWER,
      sources: [],
    });
  });

  it('lee PDFs y cita la página', async () => {
    const { accessToken } = await signUp(app, 'Gimnasio Fuerte');
    const pdf = await makePdf([
      'Bienvenidos al gimnasio.',
      'La cuota mensual cuesta $25.000 e incluye musculacion.',
    ]);
    const res = await upload(accessToken, 'cuotas.pdf', pdf).expect(202);
    expect(res.body.mimeType).toBe('application/pdf');
    expect((await waitProcessed(accessToken, res.body.id)).status).toBe(
      'ready',
    );

    const cuota = await ask(accessToken, '¿Cuánto cuesta la cuota mensual?');
    expect(cuota.body.answer).toContain('$25.000');
    expect(cuota.body.sources[0]).toMatchObject({
      documentName: 'cuotas.pdf',
      page: 2,
    });
  });

  it('un PDF sin texto queda como fallido, con el motivo', async () => {
    const { accessToken } = await signUp(app, 'Estudio Contable');
    const res = await upload(
      accessToken,
      'escaneado.pdf',
      await makePdf(['']),
    ).expect(202);
    const document = await waitProcessed(accessToken, res.body.id);
    expect(document.status).toBe('failed');
    expect(document.error).toContain('No se encontró texto');
  });

  it('cada negocio solo ve y consulta sus propios documentos', async () => {
    const a = await signUp(app, 'Negocio A');
    const b = await signUp(app, 'Negocio B');
    const document = await uploadReady(a.accessToken, 'precios.txt', PRECIOS);

    const res = await ask(b.accessToken, '¿Cuánto sale el corte con lavado?');
    expect(res.body.found).toBe(false);

    const list = await http()
      .get('/documents')
      .set(bearer(b.accessToken))
      .expect(200);
    expect(list.body).toEqual([]);
    await http()
      .get(`/documents/${document.id}`)
      .set(bearer(b.accessToken))
      .expect(404);
    await http()
      .delete(`/documents/${document.id}`)
      .set(bearer(b.accessToken))
      .expect(404);
  });

  it('al borrar un documento el asistente deja de usarlo', async () => {
    const { accessToken } = await signUp(app, 'Kiosco Luz');
    const document = await uploadReady(accessToken, 'precios.txt', PRECIOS);
    await http()
      .delete(`/documents/${document.id}`)
      .set(bearer(accessToken))
      .expect(204);

    const res = await ask(accessToken, '¿Cuánto sale el corte con lavado?');
    expect(res.body.found).toBe(false);
  });

  it('un empleado consulta pero no sube ni borra (403)', async () => {
    const owner = await signUp(app, 'Farmacia Vida');
    const document = await uploadReady(
      owner.accessToken,
      'precios.txt',
      PRECIOS,
    );
    const email = uniqueEmail('empleado');
    await http()
      .post('/members')
      .set(bearer(owner.accessToken))
      .send({ name: 'Beto Empleado', email, password: PASSWORD })
      .expect(201);
    const login = await http()
      .post('/auth/token')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = login.body.accessToken as string;

    expect((await ask(token, '¿Cuánto sale el peinado?')).body.found).toBe(
      true,
    );
    await upload(token, 'otro.txt', 'hola').expect(403);
    await http()
      .delete(`/documents/${document.id}`)
      .set(bearer(token))
      .expect(403);
  });

  it('valida el archivo: falta, vacío, formato y tamaño', async () => {
    const { accessToken } = await signUp(app, 'Librería Sur');
    await http().post('/documents').set(bearer(accessToken)).expect(400);
    await upload(accessToken, 'vacio.txt', '').expect(400);
    await upload(accessToken, 'virus.exe', 'MZ').expect(415);
    await upload(accessToken, 'enorme.txt', 'a'.repeat(60 * 1024)).expect(413);
  });

  it('sin sesión no se puede preguntar ni subir (401)', async () => {
    await http().post('/ask').send({ question: '¿Abren hoy?' }).expect(401);
    await http().get('/documents').expect(401);
  });

  it('valida la pregunta', async () => {
    const { accessToken } = await signUp(app, 'Bar Esquina');
    await http()
      .post('/ask')
      .set(bearer(accessToken))
      .send({ question: ' ' })
      .expect(400);
  });
});
