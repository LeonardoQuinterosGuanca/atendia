import type { User } from '../users/user.js';
import { MemberPolicy } from './member.policy.js';

const user = (overrides: Partial<User>): User => ({
  id: 'u1',
  businessId: 'b1',
  email: 'x@ejemplo.com',
  name: 'X',
  role: 'member',
  ...overrides,
});

describe('MemberPolicy', () => {
  const policy = new MemberPolicy();
  const owner = user({ id: 'owner', role: 'owner' });

  it('solo el dueño gestiona el equipo', () => {
    expect(policy.manage(owner)).toBe(true);
    expect(policy.manage(user({ role: 'member' }))).toBe(false);
    expect(policy.manage(null)).toBe(false);
  });

  it('el dueño saca a alguien de su negocio, pero no a sí mismo', () => {
    expect(policy.remove(owner, user({ id: 'm1' }))).toBe(true);
    expect(policy.remove(owner, owner)).toBe(false);
  });

  it('nadie saca a gente de otro negocio', () => {
    expect(policy.remove(owner, user({ id: 'm2', businessId: 'b2' }))).toBe(
      false,
    );
  });

  it('un empleado no saca a nadie', () => {
    expect(policy.remove(user({ id: 'm1' }), user({ id: 'm3' }))).toBe(false);
  });
});
