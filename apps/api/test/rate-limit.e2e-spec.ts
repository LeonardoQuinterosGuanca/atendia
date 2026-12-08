import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, PASSWORD } from './helpers.js';

// Cada archivo de test corre en su propio proceso: acá el límite del login es 3.
process.env.AUTH_RATE_LIMIT_PER_MINUTE = '3';

describe('Límite de intentos de login (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('al cuarto intento en un minuto responde 429', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/auth/token')
        .send({ email: 'adivino@ejemplo.com', password: PASSWORD });

    for (let i = 0; i < 3; i++) await attempt().expect(401);
    await attempt().expect(429);

    // El resto de la API no comparte ese límite.
    await request(app.getHttpServer()).get('/health').expect(200);
  });
});
