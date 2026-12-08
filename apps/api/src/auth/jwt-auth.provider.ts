import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';

/**
 * Lee el header `Authorization: Bearer <token>`, verifica la firma, el
 * vencimiento, el emisor y la audiencia, y carga el usuario. Se carga de la
 * base en cada pedido (no se confía en el rol guardado en el token): si al
 * usuario lo borraron o le cambiaron el rol, el cambio rige al instante.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    private readonly usersRepository: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'atendia' });
    registry.registerProvider(this);
  }

  validate({ sub }: JwtClaims) {
    return sub ? this.usersRepository.findById(sub) : null;
  }
}
