import {
  Body,
  Controller,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Public, TokenService } from '@nestjs/authentication';
import { ApiTags } from '@nestjs/swagger';
import { UsersRepository } from '../users/users.repository.js';
import { RefreshTokenDto, SignInDto, SignUpDto } from './auth.dto.js';
import { CredentialsService } from './credentials.service.js';

/**
 * Registro e inicio de sesión. Devuelve un access token corto (15 min), que
 * va en el header Authorization, y un refresh token que sirve una vez para
 * pedir el siguiente par sin volver a escribir la contraseña.
 */
@ApiTags('auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly usersRepository: UsersRepository,
    private readonly tokenService: TokenService,
  ) {}

  /** Crea el negocio y su cuenta de dueño, y deja la sesión iniciada. */
  @Post('sign-up')
  async signUp(@Body() body: SignUpDto) {
    const user = await this.usersRepository.createBusinessWithOwner({
      businessName: body.businessName,
      name: body.name,
      email: body.email,
      passwordHash: await this.credentialsService.hash(body.password),
    });
    const tokens = await this.issue(user.id);
    return { user, ...tokens };
  }

  /** Email y contraseña a cambio de tokens. */
  @Post('token')
  @HttpCode(200)
  async signIn(@Body() body: SignInDto) {
    const user = await this.credentialsService.verify(
      body.email,
      body.password,
    );
    if (!user) {
      // El mismo mensaje para email inexistente y contraseña incorrecta.
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }
    return this.issue(user.id);
  }

  /** Cambia un refresh token por un par nuevo. Uno ya usado revoca la sesión entera (401). */
  @Post('token/refresh')
  @HttpCode(200)
  refresh(@Body() body: RefreshTokenDto) {
    return this.tokenService.refresh(body.refreshToken);
  }

  /** Cierra la sesión: el refresh token y sus sucesores dejan de servir. */
  @Post('token/revoke')
  @HttpCode(204)
  async revoke(@Body() body: RefreshTokenDto) {
    await this.tokenService.revoke(body.refreshToken);
  }

  private issue(userId: string) {
    return this.tokenService.issue(userId, {
      method: 'password',
      claims: { amr: ['pwd'] },
    });
  }
}
