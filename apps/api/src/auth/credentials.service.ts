import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  hash(password: string): Promise<string> {
    return this.passwordHasher.hash(password);
  }

  /** El usuario, o `null` si el email o la contraseña no coinciden. */
  async verify(email: string, password: string): Promise<User | null> {
    const found = await this.usersRepository.findCredentials(email);
    // Sin cuenta, verify() compara contra un hash de mentira: tarda lo mismo
    // que con una contraseña incorrecta, así no se puede averiguar qué
    // emails están registrados midiendo el tiempo de respuesta.
    const valid = await this.passwordHasher.verify(
      password,
      found?.passwordHash,
    );
    if (!valid || !found) return null;

    // Si cambiaron los parámetros de scrypt, se aprovecha que tenemos la
    // contraseña en claro para actualizar el hash guardado.
    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.usersRepository.updatePasswordHash(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return found.user;
  }
}
