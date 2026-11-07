import { PaymentsFacade } from '../../../payments/public';
import { PaymentLedger, PendingTransfer } from '../../domain/ports/payment-ledger.port';

export class PaymentsModuleLedger implements PaymentLedger {
  constructor(private readonly payments: PaymentsFacade) {}

  recordPendingTransfer(input: PendingTransfer): Promise<void> {
    return this.payments.openTransfer(input);
  }
}
