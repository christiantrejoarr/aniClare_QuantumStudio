import { CustomersFacade, PaymentNotices } from '../../../customers/public';
import { DomainError } from '../../domain/errors/domain-error';
import { PaymentsError, PaymentsFacade } from '../../../payments/public';
import { ReservationView } from '../reservation-view';
import { ConfirmReservationDepositUseCase } from './confirm-reservation-deposit.use-case';
import { GetReservationUseCase } from './get-reservation.use-case';

export interface CardCheckoutResult {
  paid: boolean;
  reservation: ReservationView;
  notices: PaymentNotices | null;
}

export class CardCheckoutUseCase {
  constructor(
    private readonly payments: PaymentsFacade,
    private readonly customers: CustomersFacade,
    private readonly reservations: GetReservationUseCase,
    private readonly confirmDeposit: ConfirmReservationDepositUseCase,
  ) {}

  async open(input: { reservationId: string; guestId: string }) {
    const reservation = await this.readyReservation(input.reservationId, input.guestId);
    const guest = await this.customers.require(input.guestId);
    return this.payments.beginCardCheckout({
      reservationId: reservation.reservationId,
      guestId: guest.id,
      amountCents: reservation.depositAmountCents,
      description: reservation.serviceName || 'Cita AniClare',
      email: guest.email,
    });
  }

  async confirm(input: { reservationId: string; sessionId: string }): Promise<CardCheckoutResult> {
    const collected = await this.payments.collectedCard(input.sessionId);
    if (collected.reservationId !== input.reservationId) {
      throw new PaymentsError('PAYMENT_MISMATCH', 'El cobro no corresponde a esta cita.');
    }
    if (!collected.paid) {
      return { paid: false, reservation: await this.reservations.execute(input.reservationId), notices: null };
    }
    await this.payments.markCardPaid(collected.transactionId);
    const reservation = await this.settle(input.reservationId);
    await this.customers.link({
      guestId: collected.guestId,
      reservationId: input.reservationId,
      paymentId: collected.transactionId,
    });
    const notices = await this.customers.notifyPaid({
      guestId: collected.guestId,
      reservationId: input.reservationId,
      paymentId: collected.transactionId,
      serviceName: reservation.serviceName,
      startsAt: reservation.startsAt,
      amountCents: reservation.depositAmountCents,
    });
    return { paid: true, reservation, notices };
  }

  async webhook(raw: string, signature: string): Promise<{ received: true }> {
    const paid = this.payments.paidWebhook(raw, signature);
    if (paid) {
      await this.confirm(paid);
    }
    return { received: true };
  }

  private async readyReservation(reservationId: string, guestId: string): Promise<ReservationView> {
    const reservation = await this.reservations.execute(reservationId);
    if (reservation.customerId !== guestId) {
      throw new DomainError('INVALID_CUSTOMER', 'La cita no corresponde a esta persona.');
    }
    if (reservation.status !== 'pending_payment' || reservation.depositAmountCents <= 0) {
      throw new PaymentsError('PAYMENT_NOT_COLLECTED', 'Esta cita no tiene un cobro pendiente.');
    }
    return reservation;
  }

  private async settle(reservationId: string): Promise<ReservationView> {
    try {
      return await this.confirmDeposit.execute({ reservationId });
    } catch (error) {
      if (error instanceof DomainError && error.code === 'DEPOSIT_ALREADY_SETTLED') {
        return this.reservations.execute(reservationId);
      }
      throw error;
    }
  }
}
