export type Role = 'owner' | 'member';

/** El usuario como lo ve la app: sin el hash de la contraseña. */
export interface User {
  id: string;
  businessId: string;
  email: string;
  name: string;
  role: Role;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: User;
  }
}
