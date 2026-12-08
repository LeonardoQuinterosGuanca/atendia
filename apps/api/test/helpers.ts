import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

/** La app completa, configurada igual que en main.ts, sobre PGlite en memoria. */
export async function createTestApp(): Promise<NestExpressApplication> {
  // Import dinámico: así cada archivo de test puede ajustar process.env antes.
  const { AppModule } = await import('../src/app.module.js');
  const { setupApp } = await import('../src/setup-app.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  setupApp(app);
  await app.init();
  return app;
}

let counter = 0;
/** Un email distinto por llamada, para que los tests no choquen entre sí. */
export const uniqueEmail = (name: string) =>
  `${name}.${Date.now()}.${++counter}@ejemplo.com`;

export const PASSWORD = 'clave-de-prueba-123';

export async function signUp(
  app: NestExpressApplication,
  businessName = 'Peluquería Norte',
) {
  const email = uniqueEmail('duenio');
  const res = await request(app.getHttpServer())
    .post('/auth/sign-up')
    .send({ businessName, name: 'Ana Dueña', email, password: PASSWORD })
    .expect(201);
  return {
    email,
    user: res.body.user,
    accessToken: res.body.accessToken as string,
    refreshToken: res.body.refreshToken as string,
  };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
