import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { User } from '../users/user.js';
import { SubscribeDto } from './billing.dto.js';
import { BillingPolicy } from './billing.policy.js';
import { BillingService } from './billing.service.js';
import { PaymentProvider } from './payment.provider.js';

@ApiTags('plan')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** Plan actual, uso del mes y lo que ofrece Pro. */
  @Get()
  @Can.Anyone()
  overview(@CurrentUser() user: User) {
    return this.billing.overview(user.businessId);
  }

  /** Crea la suscripción a Pro y devuelve el link de pago de Mercado Pago. */
  @Post('subscribe')
  @HttpCode(200)
  @Can(BillingPolicy, 'manage')
  subscribe(@CurrentUser() user: User, @Body() body: SubscribeDto) {
    return this.billing.subscribe(user, body.email);
  }

  /** Vuelve a preguntarle el estado a Mercado Pago (al volver del pago). */
  @Post('sync')
  @HttpCode(200)
  @Can(BillingPolicy, 'manage')
  sync(@CurrentUser() user: User) {
    return this.billing.sync(user.businessId);
  }

  /** Cancela: no se cobra más y sigue siendo Pro hasta lo que pagó. */
  @Post('cancel')
  @HttpCode(200)
  @Can(BillingPolicy, 'manage')
  cancel(@CurrentUser() user: User) {
    return this.billing.cancel(user.businessId);
  }
}

/** Avisos de Mercado Pago (se configura en Tus integraciones > Webhooks). */
@Public()
@Controller('billing/webhooks')
export class BillingWebhookController {
  private readonly logger = new Logger(BillingWebhookController.name);

  constructor(
    private readonly billing: BillingService,
    private readonly provider: PaymentProvider,
  ) {}

  @Post('mercadopago')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async mercadoPago(
    @Req() req: Request,
    @Query() query: Record<string, string | undefined>,
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
  ) {
    const body = (req.body ?? {}) as {
      type?: string;
      data?: { id?: string | number };
    };
    const type = query.type ?? query.topic ?? body.type ?? '';
    const dataId = query['data.id'] ?? String(body.data?.id ?? '');
    if (!dataId) return { ignored: true };

    if (!this.provider.verifyWebhook({ signature, requestId, dataId })) {
      throw new UnauthorizedException('Firma inválida');
    }
    // Solo interesan los cambios de la suscripción (alta, pausa, baja).
    if (!type.includes('preapproval')) return { ignored: true };
    this.logger.log(`Webhook ${type} ${dataId}`);
    // Si falla, responde 500 y Mercado Pago lo reintenta más tarde.
    await this.billing.syncExternal(dataId);
    return { received: true };
  }
}
