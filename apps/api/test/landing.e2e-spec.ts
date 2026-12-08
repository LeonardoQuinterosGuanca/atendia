import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './helpers.js';

describe('Landing (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET / sirve la landing con headers de seguridad', async () => {
    const res = await request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Content-Type', /html/);
    expect(res.text).toContain('Atendía');
    expect(res.headers['content-security-policy']).toContain(
      "script-src 'self'",
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('sirve sus estilos y su JS', async () => {
    await request(app.getHttpServer())
      .get('/styles.css')
      .expect(200)
      .expect('Content-Type', /css/);
    await request(app.getHttpServer())
      .get('/app.js')
      .expect(200)
      .expect('Content-Type', /javascript/);
  });
});
