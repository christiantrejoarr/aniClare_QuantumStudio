import { ConfigService } from '@nestjs/config';
import { PaymentsError } from '../domain/payment-error';

export interface StripeSession {
  id: string;
  status: string;
  paymentStatus: string;
  amountTotal: number;
  clientSecret: string | null;
  reservationId: string;
  guestId: string;
  transactionId: string;
}

interface StripeSessionResponse {
  id?: string;
  status?: string;
  payment_status?: string;
  amount_total?: number;
  client_secret?: string | null;
  metadata?: { reservation_id?: string; guest_id?: string; transaction_id?: string };
  error?: { message?: string };
}

export class StripeCheckout {
  constructor(private readonly config: ConfigService) {}

  configured(): boolean {
    return this.secret().startsWith('sk_') && this.publishable().startsWith('pk_');
  }

  publishableKey(): string {
    return this.publishable();
  }

  async open(input: {
    reservationId: string;
    guestId: string;
    transactionId: string;
    amountCents: number;
    description: string;
    email: string;
  }): Promise<{ id: string; clientSecret: string }> {
    const body = new URLSearchParams();
    body.set('ui_mode', 'embedded_page');
    body.set('mode', 'payment');
    body.set('redirect_on_completion', 'never');
    body.set('locale', 'es');
    body.set('customer_email', input.email);
    body.set('line_items[0][quantity]', '1');
    body.set('line_items[0][price_data][currency]', 'mxn');
    body.set('line_items[0][price_data][unit_amount]', String(input.amountCents));
    body.set('line_items[0][price_data][product_data][name]', input.description.slice(0, 120));
    body.set('branding_settings[display_name]', 'AniClare');
    body.set('branding_settings[background_color]', '#FBEFF4');
    body.set('branding_settings[button_color]', '#2F4E6B');
    body.set('branding_settings[border_style]', 'rounded');
    body.set('branding_settings[font_family]', 'inter');
    body.set('metadata[reservation_id]', input.reservationId);
    body.set('metadata[guest_id]', input.guestId);
    body.set('metadata[transaction_id]', input.transactionId);
    const session = await this.request('POST', '/checkout/sessions', body);
    if (!session.id || !session.client_secret) {
      throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'Stripe no entregó la sesión de pago.');
    }
    return { id: session.id, clientSecret: session.client_secret };
  }

  async retrieve(sessionId: string): Promise<StripeSession> {
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      throw new PaymentsError('PAYMENT_MISMATCH', 'La sesión de pago no es válida.');
    }
    const session = await this.request('GET', `/checkout/sessions/${sessionId}`);
    if (!session.id) {
      throw new PaymentsError('PAYMENT_MISMATCH', 'No encontramos esa sesión de pago.');
    }
    return {
      id: session.id,
      status: session.status ?? '',
      paymentStatus: session.payment_status ?? '',
      amountTotal: Number(session.amount_total ?? 0),
      clientSecret: session.client_secret ?? null,
      reservationId: session.metadata?.reservation_id ?? '',
      guestId: session.metadata?.guest_id ?? '',
      transactionId: session.metadata?.transaction_id ?? '',
    };
  }

  private async request(method: 'GET' | 'POST', path: string, body?: URLSearchParams): Promise<StripeSessionResponse> {
    const secret = this.secret();
    if (!secret.startsWith('sk_')) {
      throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'Falta configurar Stripe para cobrar con tarjeta, Apple Pay u OXXO.');
    }
    let response: Response;
    try {
      response = await fetch(`https://api.stripe.com/v1${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${secret}`,
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        body,
      });
    } catch {
      throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'No pudimos contactar a Stripe.');
    }
    const payload = (await response.json()) as StripeSessionResponse;
    if (!response.ok) {
      const detail = payload.error?.message ?? '';
      if (/at least \$10\.00 mxn/i.test(detail)) {
        throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'Stripe cobra a partir de $10 MXN.');
      }
      throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'Stripe no pudo abrir el cobro.');
    }
    return payload;
  }

  private secret(): string {
    return (this.config.get<string>('STRIPE_SECRET_KEY') ?? '').trim();
  }

  private publishable(): string {
    return (this.config.get<string>('STRIPE_PUBLISHABLE_KEY') ?? '').trim();
  }
}
