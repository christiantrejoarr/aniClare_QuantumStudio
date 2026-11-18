import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';

@Injectable()
export class CommunicationsSchemaInitializer implements OnModuleInit {
  private readonly logger = new Logger(CommunicationsSchemaInitializer.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    const schema = readFileSync(join(__dirname, 'sql', '001_communications.sql'), 'utf8');
    await this.dataSource.query(schema);
    this.logger.log('Esquema de comunicación listo');
  }
}
