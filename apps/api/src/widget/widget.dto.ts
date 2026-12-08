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

  /** Color principal del widget, por ejemplo #8b5cf6. */
  @IsOptional()
  @IsHexColor()
  color?: string;
}
