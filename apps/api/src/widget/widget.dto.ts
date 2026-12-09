import { Transform } from 'class-transformer';
import {
  IsHexColor,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateWidgetDto {
  /** El primer mensaje del chat. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  greeting?: string;

  /**
   * Por dónde consultar lo que el asistente no sabe, por ejemplo
   * "WhatsApp +54 9 387 600-0000". Vacío lo borra.
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(120)
  contact?: string;

  /** Color principal del widget, por ejemplo #8b5cf6. */
  @IsOptional()
  @IsHexColor()
  color?: string;
}
