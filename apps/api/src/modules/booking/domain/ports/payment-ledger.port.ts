export interface PendingTransfer {
  reservationId: string;
  amountCents: number;
  reference: string;
}

export interface PaymentLedger {
  recordPendingTransfer(input: PendingTransfer): Promise<void>;
}

export const PAYMENT_LEDGER = Symbol('PAYMENT_LEDGER');
