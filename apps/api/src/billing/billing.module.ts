import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  BillingController,
  BillingWebhookController,
} from './billing.controller.js';
import { BillingPolicy } from './billing.policy.js';
import { BillingRepository } from './billing.repository.js';
import { BillingService } from './billing.service.js';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { MercadoPagoProvider } from './mercadopago.provider.js';
import { PaymentProvider } from './payment.provider.js';

@Module({
  controllers: [BillingController, BillingWebhookController],
  providers: [
    BillingRepository,
    BillingService,
    BillingPolicy,
    {
      // Mercado Pago con credenciales; si no, cobro simulado (en producción,
      // deshabilitado: nadie puede pasar a Pro sin pagar).
      provide: PaymentProvider,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const token = config.get('MERCADOPAGO_ACCESS_TOKEN', { infer: true });
        if (token) {
          return new MercadoPagoProvider(
            token,
            config.get('MERCADOPAGO_WEBHOOK_SECRET', { infer: true }),
          );
        }
        const production = config.get('NODE_ENV') === 'production';
        if (config.get('NODE_ENV') === 'development') {
          new Logger('BillingModule').warn(
            'Sin MERCADOPAGO_ACCESS_TOKEN: el plan Pro usa un cobro simulado.',
          );
        }
        return new FakePaymentProvider(!production);
      },
    },
  ],
  exports: [BillingService],
})
export class BillingModule {}
