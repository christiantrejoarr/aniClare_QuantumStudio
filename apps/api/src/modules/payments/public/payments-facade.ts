import { ConfigService } from '@nestjs/config';
import { PayoutAccount, requirePayoutAccount } from '../domain/payout-account';
import { PaymentsError } from '../domain/payment-error';
import { PaymentStore, PaymentTransactionRecord } from '../infrastructure/persistence/payment-store';
import { StripeCheckout } from '../infrastructure/stripe-checkout';
import { stripeSignatureValid } from '../infrastructure/stripe-signature';

export interface PayoutAccountView {
  bankName: string;
  holderName: string;
  clabe: string;
}

export interface PaymentInstructionsView {
  available: boolean;
  bankName: string;
  holderName: string;
  clabe: string;
}

export interface PaymentTransactionView {
  id: string;
  reservationId: string | null;
  amountCents: number;
  currency: 'MXN';
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  provider: string;
  providerReference: string | null;
  createdAt: string;
  settledAt: string | null;
}

export interface CardCheckoutView {
  clientSecret: string;
  publishableKey: string;
  sessionId: string;
  transactionId: string;
}

export interface CollectedCardView {
  paid: boolean;
  reservationId: string;
  guestId: string;
  transactionId: string;
  amountCents: number;
}

export class PaymentsFacade {
  constructor(
    private readonly store: PaymentStore,
    private readonly stripe: StripeCheckout | null = null,
    private readonly config: ConfigService | null = null,
  ) {}

  cardPaymentsAvailable(): boolean {
    return this.stripe?.configured() === true;
  }

  async payoutAccount(): Promise<PayoutAccountView> {
    return (await this.store.readAccount()) ?? { bankName: '', holderName: '', clabe: '' };
  }

  async instructions(): Promise<PaymentInstructionsView> {
    const account = await this.store.readAccount();
    if (!account?.clabe) {
      return { available: false, bankName: '', holderName: '', clabe: '' };
    }
    return { available: true, bankName: account.bankName, holderName: account.holderName, clabe: account.clabe };
  }

  openTransfer(input: { reservationId: string; amountCents: number; reference: string }): Promise<void> {
    return this.store.openTransfer(input);
  }

  async beginCardCheckout(input: {
    reservationId: string;
    guestId: string;
    amountCents: number;
    description: string;
    email: string;
  }): Promise<CardCheckoutView> {
    const stripe = this.requireStripe();
    const existing = await this.store.findOpenCard(input.reservationId);
    if (existing?.providerReference) {
      const session = await stripe.retrieve(existing.providerReference);
      if (session.status === 'open' && session.clientSecret && session.amountTotal === Number(existing.amountCents)) {
        return {
          clientSecret: session.clientSecret,
          publishableKey: stripe.publishableKey(),
          sessionId: session.id,
          transactionId: existing.id,
        };
      }
    }
    const transactionId = existing?.id ?? (await this.store.openCard(input));
    try {
      const session = await stripe.open({ ...input, transactionId });
      await this.store.attachCardSession(transactionId, session.id);
      return {
        clientSecret: session.clientSecret,
        publishableKey: stripe.publishableKey(),
        sessionId: session.id,
        transactionId,
      };
    } catch (error) {
      if (!existing) {
        await this.store.markFailed(transactionId);
      }
      throw error;
    }
  }

  async collectedCard(sessionId: string): Promise<CollectedCardView> {
    const session = await this.requireStripe().retrieve(sessionId);
    const transaction = await this.store.findByReference(session.id);
    if (!transaction || transaction.id !== session.transactionId || Number(transaction.amountCents) !== session.amountTotal) {
      throw new PaymentsError('PAYMENT_MISMATCH', 'El cobro no coincide con la cita.');
    }
    return {
      paid: session.paymentStatus === 'paid',
      reservationId: session.reservationId,
      guestId: session.guestId,
      transactionId: transaction.id,
      amountCents: Number(transaction.amountCents),
    };
  }

  markCardPaid(transactionId: string): Promise<void> {
    return this.store.markPaid(transactionId);
  }

  paidWebhook(raw: string, signature: string): { reservationId: string; sessionId: string } | null {
    const secret = (this.config?.get<string>('STRIPE_WEBHOOK_SECRET') ?? '').trim();
    if (!stripeSignatureValid(raw, signature, secret)) {
      throw new PaymentsError('PAYMENT_MISMATCH', 'La notificación de Stripe no es válida.');
    }
    let event: { type?: string; data?: { object?: { id?: string; payment_status?: string; metadata?: { reservation_id?: string } } } };
    try {
      event = JSON.parse(raw) as typeof event;
    } catch {
      throw new PaymentsError('PAYMENT_MISMATCH', 'La notificación de Stripe no se pudo leer.');
    }
    const session = event.data?.object;
    if (event.type !== 'checkout.session.completed' || !session?.id || !session.metadata?.reservation_id || session.payment_status !== 'paid') {
      return null;
    }
    return { reservationId: session.metadata.reservation_id, sessionId: session.id };
  }

  private requireStripe(): StripeCheckout {
    if (!this.stripe?.configured()) {
      throw new PaymentsError('PAYMENT_GATEWAY_UNAVAILABLE', 'Falta configurar Stripe para cobrar con tarjeta, Apple Pay u OXXO.');
    }
    return this.stripe;
  }

  async savePayoutAccount(input: PayoutAccount): Promise<PayoutAccountView> {
    const account = requirePayoutAccount(input);
    await this.store.saveAccount(account);
    return this.payoutAccount();
  }

  async transactions(): Promise<PaymentTransactionView[]> {
    const rows = await this.store.listTransactions();
    return rows.map(toTransaction);
  }
}

function toTransaction(row: PaymentTransactionRecord): PaymentTransactionView {
  return {
    id: row.id,
    reservationId: row.reservationId,
    amountCents: row.amountCents,
    currency: row.currency === 'MXN' ? 'MXN' : 'MXN',
    status: row.status,
    provider: row.provider,
    providerReference: row.providerReference,
    createdAt: asIso(row.createdAt),
    settledAt: row.settledAt ? asIso(row.settledAt) : null,
  };
}

function asIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}
