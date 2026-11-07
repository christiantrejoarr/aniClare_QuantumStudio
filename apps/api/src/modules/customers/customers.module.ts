import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { GuestNotifier } from './infrastructure/guest-notifier';
import { CustomerStore } from './infrastructure/persistence/customer-store';
import { CustomersSchemaInitializer } from './infrastructure/persistence/customers-schema.initializer';
import { CustomersController } from './presentation/http/customers.controller';
import { CustomersFacade } from './public/customers-facade';

@Module({
  controllers: [CustomersController],
  providers: [
    {
      provide: CustomerStore,
      useFactory: (dataSource: DataSource) => new CustomerStore(dataSource),
      inject: [DataSource],
    },
    CustomersSchemaInitializer,
    {
      provide: CustomersFacade,
      useFactory: (store: CustomerStore, config: ConfigService) => new CustomersFacade(store, new GuestNotifier(config)),
      inject: [CustomerStore, ConfigService],
    },
  ],
  exports: [CustomersFacade],
})
export class CustomersModule {}
