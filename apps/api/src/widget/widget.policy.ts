import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.js';

@Policy()
export class WidgetPolicy {
  // Cambiar cómo se ve o regenerar la clave afecta la web del negocio.
  manage(user: User | null) {
    return user?.role === 'owner';
  }
}
