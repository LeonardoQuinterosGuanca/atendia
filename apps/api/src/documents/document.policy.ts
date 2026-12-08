import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.js';

/** Qué documentos ve y toca cada uno. */
@Policy()
export class DocumentPolicy {
  // Subir y borrar cambia lo que el asistente responde: solo el dueño.
  manage(user: User | null) {
    return user?.role === 'owner';
  }
}
