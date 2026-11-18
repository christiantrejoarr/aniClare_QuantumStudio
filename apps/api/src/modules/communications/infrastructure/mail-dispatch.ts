import { ConfigService } from '@nestjs/config';

export class MailDispatch {
  constructor(private readonly config: ConfigService) {}

  ready(): boolean {
    return this.key().length > 0;
  }

  async send(from: string, to: string, subject: string, text: string): Promise<'sent' | 'failed'> {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.key()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      return response.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  private key(): string {
    return (this.config.get<string>('RESEND_API_KEY') ?? '').trim();
  }
}
