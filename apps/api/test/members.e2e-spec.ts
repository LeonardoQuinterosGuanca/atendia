import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  bearer,
  createTestApp,
  PASSWORD,
  signUp,
  uniqueEmail,
} from './helpers.js';

describe('Equipo y aislamiento entre negocios (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  /** Un negocio con su dueño y un empleado ya logueado. */
  async function businessWithMember(name: string) {
    const owner = await signUp(app, name);
    const email = uniqueEmail('empleado');
    const created = await http()
      .post('/members')
      .set(bearer(owner.accessToken))
      .send({ name: 'Beto Empleado', email, password: PASSWORD })
      .expect(201);
    const login = await http()
      .post('/auth/token')
      .send({ email, password: PASSWORD })
      .expect(200);
    return {
      owner,
      member: created.body,
      memberToken: login.body.accessToken as string,
    };
  }

  it('el dueño suma un empleado, que entra con rol member', async () => {
    const { member, memberToken } = await businessWithMember('Óptica Centro');
    expect(member).toMatchObject({ role: 'member', name: 'Beto Empleado' });

    const list = await http()
      .get('/members')
      .set(bearer(memberToken))
      .expect(200);
    expect(list.body).toHaveLength(2);
  });

  it('un empleado no puede sumar ni sacar gente (403)', async () => {
    const { owner, memberToken } = await businessWithMember('Veterinaria Sol');
    await http()
      .post('/members')
      .set(bearer(memberToken))
      .send({
        name: 'Intruso',
        email: uniqueEmail('intruso'),
        password: PASSWORD,
      })
      .expect(403);
    await http()
      .delete(`/members/${owner.user.id}`)
      .set(bearer(memberToken))
      .expect(403);
  });

  it('el dueño no se puede sacar a sí mismo', async () => {
    const { owner } = await businessWithMember('Librería Sur');
    await http()
      .delete(`/members/${owner.user.id}`)
      .set(bearer(owner.accessToken))
      .expect(403);
  });

  it('un negocio no ve ni toca a la gente de otro (404, como si no existiera)', async () => {
    const a = await businessWithMember('Negocio A');
    const b = await businessWithMember('Negocio B');

    const listB = await http()
      .get('/members')
      .set(bearer(b.owner.accessToken))
      .expect(200);
    const idsB = listB.body.map((u: { id: string }) => u.id);
    expect(idsB).not.toContain(a.member.id);
    expect(idsB).not.toContain(a.owner.user.id);

    await http()
      .delete(`/members/${a.member.id}`)
      .set(bearer(b.owner.accessToken))
      .expect(404);
    // El empleado de A sigue entrando.
    await http().get('/me').set(bearer(a.memberToken)).expect(200);
  });

  it('al sacar a alguien, su token deja de servir al instante', async () => {
    const { owner, member, memberToken } =
      await businessWithMember('Taller Norte');
    await http()
      .delete(`/members/${member.id}`)
      .set(bearer(owner.accessToken))
      .expect(204);
    await http().get('/me').set(bearer(memberToken)).expect(401);
  });

  it('valida el id de la URL', async () => {
    const { owner } = await businessWithMember('Florería');
    await http()
      .delete('/members/no-es-un-uuid')
      .set(bearer(owner.accessToken))
      .expect(400);
  });
});
