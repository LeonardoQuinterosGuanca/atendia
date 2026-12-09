import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * El negocio llegó al límite de su plan. Es un 402 (Payment Required): en
 * los endpoints JSON sale con ese código y el mensaje; en streaming, sse.ts
 * lo manda como evento de error.
 */
export class PlanLimitError extends HttpException {
  constructor(message: string) {
    super(message, HttpStatus.PAYMENT_REQUIRED);
  }
}
