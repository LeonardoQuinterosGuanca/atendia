import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';

@ApiTags('members')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly usersRepository: UsersRepository) {}

  /** Quién soy y de qué negocio: lo primero que pide el panel al entrar. */
  @Get()
  @Can.Anyone()
  async me(@CurrentUser() user: User) {
    const business = await this.usersRepository.findBusiness(user.businessId);
    return { user, business };
  }
}
