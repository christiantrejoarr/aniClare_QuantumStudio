import { Reservation } from '../../domain/entities/reservation';
import { DomainError } from '../../domain/errors/domain-error';
import { reservationScheduled } from '../../domain/events/booking-events';
import { BookingPolicy } from '../../domain/ports/booking-policy.port';
import { BookingRepository } from '../../domain/ports/booking-repository.port';
import { Clock } from '../../domain/ports/clock.port';
import { DepositPayment } from '../../domain/ports/deposit-payment.port';
import { PaymentLedger } from '../../domain/ports/payment-ledger.port';
import { EventPublisher } from '../../domain/ports/event-publisher.port';
import { ServiceCatalog } from '../../domain/ports/service-catalog.port';
import { TherapistDirectory } from '../../domain/ports/therapist-directory.port';
import { WorkingHours } from '../../domain/ports/working-hours.port';
import { CustomerId, ReservationId, ServiceId, TherapistId } from '../../domain/value-objects/identifiers';
import { TimeSlot } from '../../domain/value-objects/time-slot';
import { ReservationView, toReservationView } from '../reservation-view';

export interface ScheduleReservationCommand {
  customerId: string;
  serviceId: string;
  therapistId: string;
  startsAt: Date;
  coverage?: 'deposit' | 'full';
  settlement?: 'transfer' | 'card';
}

export class CreateReservationUseCase {
  constructor(
    private readonly catalog: ServiceCatalog,
    private readonly therapists: TherapistDirectory,
    private readonly policies: BookingPolicy,
    private readonly repository: BookingRepository,
    private readonly deposits: DepositPayment,
    private readonly events: EventPublisher,
    private readonly clock: Clock,
    private readonly hours: WorkingHours,
    private readonly ledger: PaymentLedger | null = null,
  ) {}

  async execute(command: ScheduleReservationCommand): Promise<ReservationView> {
    const now = this.clock.now();
    const serviceId = ServiceId.from(command.serviceId);
    const offering = await this.catalog.findById(serviceId);
    if (!offering) {
      throw new DomainError('UNKNOWN_SERVICE', 'Ese servicio no está en el catálogo.');
    }

    const customerId = CustomerId.from(command.customerId);
    const therapistId = TherapistId.from(command.therapistId);
    if (!(await this.therapists.isBookable(therapistId))) {
      throw new DomainError('UNKNOWN_THERAPIST', 'Esa terapeuta no está en el equipo.');
    }
    const slot = TimeSlot.fromStartAndDuration(command.startsAt, offering.durationMinutes);
    if (!(await this.hours.isOpen(slot))) {
      throw new DomainError('OUTSIDE_WORKING_HOURS', 'Ese horario está fuera de la jornada.');
    }
    const policy = await this.policies.current();

    await this.repository.expirePendingHolds(now);
    const overlap = await this.repository.findActiveOverlap(therapistId, slot, now);
    if (overlap?.customerId.equals(customerId)) {
      throw new DomainError('CUSTOMER_ALREADY_BOOKED', 'Ya tienes una reserva en ese horario.');
    }
    if (overlap) {
      throw new DomainError(
        'SLOT_SATURATED',
        'Ese horario ya está ocupado. Puedes entrar a la lista de espera.',
      );
    }

    const due = command.coverage === 'full' ? offering.price : offering.deposit;
    const reservationId = ReservationId.generate();
    let paymentReference: string | null = null;
    if (due.amountCents > 0) {
      const payment = await this.deposits.request({
        reservationId,
        customerId,
        amount: due,
      });
      paymentReference = payment.reference;
    }

    const reservation = Reservation.schedule({
      id: reservationId,
      customerId,
      serviceId,
      therapistId,
      slot,
      depositAmount: due,
      policy: policy.cancellation,
      paymentReference,
      serviceName: offering.name,
      price: offering.price,
      now,
      holdMinutes: policy.holdMinutes,
    });

    await this.repository.saveReservation(reservation);
    if (paymentReference && due.amountCents > 0 && this.ledger && command.settlement !== 'card') {
      await this.ledger.recordPendingTransfer({
        reservationId: reservation.id.value,
        amountCents: due.amountCents,
        reference: paymentReference,
      });
    }
    await this.events.publish([reservationScheduled(reservation, offering.name, now)]);
    return toReservationView(reservation);
  }
}
