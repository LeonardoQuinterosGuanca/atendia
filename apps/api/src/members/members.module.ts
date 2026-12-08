import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { MeController } from './me.controller.js';
import { MemberPolicy } from './member.policy.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [UsersModule, AuthModule],
  controllers: [MembersController, MeController],
  providers: [MembersService, MemberPolicy],
})
export class MembersModule {}
