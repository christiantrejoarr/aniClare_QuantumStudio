import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { CommunicationsSchemaInitializer } from './infrastructure/persistence/communications-schema.initializer';
import { CommunicationsStore } from './infrastructure/persistence/communications-store';
import { CommunicationsFacade, communicationsFacade } from './public';

@Module({
  providers: [
    {
      provide: CommunicationsStore,
      useFactory: (dataSource: DataSource) => new CommunicationsStore(dataSource),
      inject: [DataSource],
    },
    CommunicationsSchemaInitializer,
    {
      provide: CommunicationsFacade,
      useFactory: (store: CommunicationsStore, config: ConfigService) => communicationsFacade(store, config),
      inject: [CommunicationsStore, ConfigService],
    },
  ],
  exports: [CommunicationsFacade],
})
export class CommunicationsModule {}
