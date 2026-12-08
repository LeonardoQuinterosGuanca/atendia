import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.js';

/** Quién puede gestionar el equipo de un negocio. */
@Policy()
export class MemberPolicy {
  // Se chequea en la ruta, antes de leer nada: por eso acepta `null` (sin sesión).
  manage(user: User | null) {
    return user?.role === 'owner';
  }

  // Se chequea en el servicio, con el miembro ya cargado.
  remove(user: User, member: User) {
    return (
      user.role === 'owner' &&
      member.businessId === user.businessId &&
      member.id !== user.id // el dueño no se puede borrar a sí mismo
    );
  }
}
