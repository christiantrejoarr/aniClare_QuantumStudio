import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { PaymentStore } from './infrastructure/persistence/payment-store';
import { PaymentsSchemaInitializer } from './infrastructure/persistence/payments-schema.initializer';
import { StripeCheckout } from './infrastructure/stripe-checkout';
import { PaymentsController } from './presentation/http/payments.controller';
import { PaymentsFacade } from './public/payments-facade';

@Module({
  controllers: [PaymentsController],
  providers: [
    {
      provide: PaymentStore,
      useFactory: (dataSource: DataSource, config: ConfigService) => new PaymentStore(dataSource, config),
      inject: [DataSource, ConfigService],
    },
    PaymentsSchemaInitializer,
    {
      provide: PaymentsFacade,
      useFactory: (store: PaymentStore, config: ConfigService) => new PaymentsFacade(store, new StripeCheckout(config), config),
      inject: [PaymentStore, ConfigService],
    },
  ],
  exports: [PaymentsFacade],
})
export class PaymentsModule {}
