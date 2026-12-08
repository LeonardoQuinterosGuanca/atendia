import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class AskDto {
  /** Lo que preguntaría un cliente del negocio. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question: string;
}

export class ListQuestionsDto {
  /** true: solo las respondidas; false: solo las que quedaron sin respuesta. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  found?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class StatsQueryDto {
  /** Cuántos días mirar hacia atrás, contando hoy (7, 30 o 90). */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsIn([7, 30, 90])
  days?: number;

  /**
   * Minutos a sumarle a UTC para llegar a la hora local (Argentina: -180),
   * así "hoy" es el hoy del negocio. En el navegador: -new Date().getTimezoneOffset().
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(-720)
  @Max(840)
  tzOffset?: number;
}
