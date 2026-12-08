import { Injectable, NotFoundException } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { CredentialsService } from '../auth/credentials.service.js';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';
import type { CreateMemberDto } from './members.dto.js';
import { MemberPolicy } from './member.policy.js';

@Injectable()
export class MembersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly credentialsService: CredentialsService,
    private readonly authorizationService: AuthorizationService,
    private readonly tokenService: TokenService,
  ) {}

  /** El equipo del negocio de quien pregunta, y de ningún otro. */
  list(user: User) {
    return this.usersRepository.listByBusiness(user.businessId);
  }

  async create(user: User, input: CreateMemberDto) {
    return this.usersRepository.createMember({
      businessId: user.businessId,
      name: input.name,
      email: input.email,
      passwordHash: await this.credentialsService.hash(input.password),
      role: 'member',
    });
  }

  async remove(user: User, memberId: string) {
    // Se busca dentro del negocio: el id de alguien de otro negocio da 404,
    // igual que uno que no existe, así no se puede saber si existe.
    const member = await this.usersRepository.findInBusiness(
      memberId,
      user.businessId,
    );
    if (!member) throw new NotFoundException();

    await this.authorizationService.authorize(
      MemberPolicy,
      'remove',
      user,
      member,
    );
    await this.usersRepository.deleteInBusiness(member.id, user.businessId);
    // Sus refresh tokens dejan de servir; los access tokens ya emitidos
    // fallan en el próximo pedido porque JwtAuth no encuentra al usuario.
    await this.tokenService.revokeAll(member.id);
  }
}
