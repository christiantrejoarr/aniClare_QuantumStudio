import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';

@Injectable()
export class PaymentsSchemaInitializer implements OnModuleInit {
  private readonly logger = new Logger(PaymentsSchemaInitializer.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    const schema = readFileSync(join(__dirname, 'sql', '001_payments.sql'), 'utf8');
    const guest = readFileSync(join(__dirname, 'sql', '002_payment_guest.sql'), 'utf8');
    await this.dataSource.query(schema);
    await this.dataSource.query(guest);
    this.logger.log('Esquema de pagos listo');
  }
}
