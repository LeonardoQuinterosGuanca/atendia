import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { User } from '../users/user.js';
import { CreateMemberDto } from './members.dto.js';
import { MemberPolicy } from './member.policy.js';
import { MembersService } from './members.service.js';

@ApiTags('members')
@ApiBearerAuth()
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  /** Todo el equipo puede ver quiénes son. */
  @Get()
  @Can.Anyone()
  list(@CurrentUser() user: User) {
    return this.membersService.list(user);
  }

  /** Solo el dueño suma gente. */
  @Post()
  @Can(MemberPolicy, 'manage')
  create(@CurrentUser() user: User, @Body() body: CreateMemberDto) {
    return this.membersService.create(user, body);
  }

  /** Solo el dueño saca gente, y no a sí mismo (se chequea en el servicio). */
  @Delete(':id')
  @HttpCode(204)
  @Can.Anyone()
  async remove(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.membersService.remove(user, id);
  }
}
