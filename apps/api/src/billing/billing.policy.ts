import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.js';

@Policy()
export class BillingPolicy {
  // Contratar o cancelar el plan es cosa del dueño.
  manage(user: User | null) {
    return user?.role === 'owner';
  }
}
