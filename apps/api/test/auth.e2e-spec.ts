import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { bearer, createTestApp, PASSWORD, signUp } from './helpers.js';

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /health responde sin sesión', async () => {
    await http()
      .get('/health')
      .expect(200, { status: 'ok', database: 'up', commit: null });
  });

  describe('registro', () => {
    it('crea el negocio, el dueño y devuelve tokens', async () => {
      const { user, accessToken, refreshToken } = await signUp(app);
      expect(user).toMatchObject({ role: 'owner', name: 'Ana Dueña' });
      expect(user.passwordHash).toBeUndefined();
      expect(accessToken).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/); // un JWT
      expect(refreshToken).toBeTruthy();
    });

    it('rechaza datos inválidos con 400', async () => {
      await http()
        .post('/auth/sign-up')
        .send({
          businessName: 'X',
          name: 'Ana',
          email: 'no-es-email',
          password: 'corta',
        })
        .expect(400);
    });

    it('rechaza campos que no existen (por ejemplo, querer elegir el rol)', async () => {
      await http()
        .post('/auth/sign-up')
        .send({
          businessName: 'Negocio',
          name: 'Ana',
          email: 'ana.rol@ejemplo.com',
          password: PASSWORD,
          role: 'owner',
        })
        .expect(400);
    });

    it('no deja registrar dos veces el mismo email, aunque cambien las mayúsculas', async () => {
      const { email } = await signUp(app);
      await http()
        .post('/auth/sign-up')
        .send({
          businessName: 'Otro',
          name: 'Otra',
          email: email.toUpperCase(),
          password: PASSWORD,
        })
        .expect(409);
    });
  });

  describe('login', () => {
    it('da tokens con la contraseña correcta y 401 con la incorrecta', async () => {
      const { email } = await signUp(app);
      await http()
        .post('/auth/token')
        .send({ email, password: 'otra-clave-cualquiera' })
        .expect(401);
      await http()
        .post('/auth/token')
        .send({ email: 'nadie@ejemplo.com', password: PASSWORD })
        .expect(401);
      const res = await http()
        .post('/auth/token')
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(res.body).toMatchObject({ expiresIn: 900 });
    });

    it('GET /me pide sesión y devuelve el usuario con su negocio', async () => {
      await http().get('/me').expect(401);
      await http().get('/me').set(bearer('token-falso')).expect(401);

      const { accessToken } = await signUp(app, 'Kiosco Sur');
      const res = await http().get('/me').set(bearer(accessToken)).expect(200);
      expect(res.body.business).toMatchObject({ name: 'Kiosco Sur' });
      expect(res.body.user.businessId).toBe(res.body.business.id);
    });

    it('rechaza pedidos que vienen de otro sitio (CSRF)', async () => {
      await http()
        .post('/auth/token')
        .set('Origin', 'https://sitio-malicioso.example')
        .set('Sec-Fetch-Site', 'cross-site')
        .send({ email: 'x@ejemplo.com', password: PASSWORD })
        .expect(403);
    });
  });

  describe('refresh tokens', () => {
    it('rotan: cada uno sirve una sola vez', async () => {
      const { refreshToken } = await signUp(app);
      const first = await http()
        .post('/auth/token/refresh')
        .send({ refreshToken })
        .expect(200);
      expect(first.body.refreshToken).not.toBe(refreshToken);
      await http().get('/me').set(bearer(first.body.accessToken)).expect(200);
    });

    it('si reaparece uno usado (robo), se revoca toda la sesión', async () => {
      const { refreshToken } = await signUp(app);
      const next = await http()
        .post('/auth/token/refresh')
        .send({ refreshToken })
        .expect(200);

      // Alguien reusa el token viejo: 401...
      await http()
        .post('/auth/token/refresh')
        .send({ refreshToken })
        .expect(401);
      // ...y el sucesor legítimo tampoco sirve más: hay que volver a iniciar sesión.
      await http()
        .post('/auth/token/refresh')
        .send({ refreshToken: next.body.refreshToken })
        .expect(401);
    });

    it('cerrar sesión invalida el refresh token', async () => {
      const { refreshToken } = await signUp(app);
      await http()
        .post('/auth/token/revoke')
        .send({ refreshToken })
        .expect(204);
      await http()
        .post('/auth/token/refresh')
        .send({ refreshToken })
        .expect(401);
    });
  });
});
