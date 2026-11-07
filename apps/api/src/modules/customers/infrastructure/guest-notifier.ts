import { ConfigService } from '@nestjs/config';

export type NoticeStatus = 'sent' | 'failed' | 'skipped';

export class GuestNotifier {
  constructor(private readonly config: ConfigService) {}

  async email(to: string, subject: string, text: string): Promise<NoticeStatus> {
    const key = (this.config.get<string>('RESEND_API_KEY') ?? '').trim();
    if (!key) {
      return 'skipped';
    }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: (this.config.get<string>('MAIL_FROM') ?? '').trim() || 'AniClare <noreply@aniclare.mx>',
          to: [to],
          subject,
          text,
        }),
      });
      return response.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  async whatsapp(phoneE164: string, text: string): Promise<NoticeStatus> {
    const token = (this.config.get<string>('WHATSAPP_TOKEN') ?? '').trim();
    const phoneId = (this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID') ?? '').trim();
    if (!token || !phoneId) {
      return 'skipped';
    }
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phoneE164.replace('+', ''),
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      });
      return response.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }
}
