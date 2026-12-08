import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SignUpDto {
  /** Nombre del negocio, por ejemplo "Peluquería Norte". */
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  businessName: string;

  /** Nombre de la persona dueña de la cuenta. */
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password: string;
}

export class SignInDto {
  @IsEmail()
  email: string;

  // Sin mínimo: una contraseña creada con una regla anterior tiene que seguir andando.
  @IsString()
  @MaxLength(128)
  password: string;
}

export class RefreshTokenDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  refreshToken: string;
}
