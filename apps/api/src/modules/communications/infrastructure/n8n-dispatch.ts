import { ConfigService } from '@nestjs/config';

export interface ReceiptAutomation {
  senderEmail: string;
  senderPhone: string;
  toEmail: string;
  toPhone: string;
  serviceName: string;
  therapistName: string;
  day: string;
  time: string;
  whenLabel: string;
  amount: string;
  reference: string;
  title: string;
  text: string;
}

export class N8nDispatch {
  constructor(private readonly config: ConfigService) {}

  ready(): boolean {
    return this.url().length > 0;
  }

  async send(payload: ReceiptAutomation): Promise<'sent' | 'failed'> {
    try {
      const response = await fetch(this.url(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return response.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  private url(): string {
    return (this.config.get<string>('N8N_WEBHOOK_URL') ?? '').trim();
  }
}
