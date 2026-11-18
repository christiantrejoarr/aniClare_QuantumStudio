import { ConfigService } from '@nestjs/config';

export class WhatsappDispatch {
  constructor(private readonly config: ConfigService) {}

  ready(): boolean {
    return this.token().length > 0 && this.phoneId().length > 0;
  }

  async send(toPhoneE164: string, text: string): Promise<'sent' | 'failed'> {
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${this.phoneId()}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toPhoneE164.replace('+', ''),
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      });
      return response.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  private token(): string {
    return (this.config.get<string>('WHATSAPP_TOKEN') ?? '').trim();
  }

  private phoneId(): string {
    return (this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID') ?? '').trim();
  }
}
