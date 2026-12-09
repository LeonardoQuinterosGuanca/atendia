import {
  ArgumentsHost,
  Catch,
  HttpException,
  type HttpServer,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import * as Sentry from '@sentry/node';

/**
 * Reporte de errores a Sentry. Es opcional: sin SENTRY_DSN no se inicializa y
 * reportError/reportWarning no hacen nada (desarrollo, tests, CI).
 */
let enabled = false;

export function initErrorReporting(options: {
  dsn?: string;
  environment: string;
  release?: string;
}) {
  if (!options.dsn) return false;
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    release: options.release,
    // Solo errores: sin trazas de rendimiento (gastan cuota del plan gratis).
    tracesSampleRate: 0,
    // Los pedidos traen contraseñas, tokens y preguntas de visitantes con
    // datos personales: a Sentry solo va el error y dónde pasó.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
    },
  });
  enabled = true;
  return true;
}

export function reportError(error: unknown, extra?: Record<string, unknown>) {
  if (enabled) Sentry.captureException(error, { extra });
}

/**
 * Algo que no es un bug pero hay que mirar (la cuota de la IA agotada). Se
 * agrupa por mensaje: cien visitantes sin respuesta son un solo aviso.
 */
export function reportWarning(
  message: string,
  extra?: Record<string, unknown>,
) {
  if (enabled) {
    Sentry.captureMessage(message, {
      level: 'warning',
      extra,
      fingerprint: [message],
    });
  }
}

/**
 * Manda a Sentry los errores 5xx (y cualquier excepción inesperada) y después
 * responde como siempre. Los 4xx son errores del cliente: no se reportan.
 */
@Catch()
export class ReportingExceptionFilter extends BaseExceptionFilter {
  constructor(httpAdapter: HttpServer) {
    super(httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost) {
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) reportError(exception);
    super.catch(exception, host);
  }
}
