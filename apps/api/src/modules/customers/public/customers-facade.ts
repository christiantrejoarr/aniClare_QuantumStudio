import { CustomersError, GuestProfile, requireGuest } from '../domain/guest';
import { GuestNotifier, NoticeStatus } from '../infrastructure/guest-notifier';
import { AppointmentLinkRecord, CustomerStore } from '../infrastructure/persistence/customer-store';

export interface GuestView {
  id: string;
  givenName: string;
  familyName: string;
  phone: string;
  email: string;
}

export interface PaymentNotices {
  email: NoticeStatus;
  whatsapp: NoticeStatus;
}

export class CustomersFacade {
  constructor(
    private readonly store: CustomerStore,
    private readonly notifier: GuestNotifier | null = null,
  ) {}

  async register(input: { givenName?: string; familyName?: string; phone?: string; email?: string }): Promise<GuestView> {
    const guest = await this.store.saveGuest(requireGuest(input));
    return toView(guest);
  }

  async require(id: string): Promise<GuestView & { phoneE164: string }> {
    const guest = await this.store.findGuest(id);
    if (!guest) {
      throw new CustomersError('GUEST_NOT_FOUND', 'No encontramos a la persona de la cita.');
    }
    return { ...toView(guest), phoneE164: guest.phoneE164 };
  }

  links(guestId: string): Promise<AppointmentLinkRecord[]> {
    return this.store.links(guestId);
  }

  link(input: { guestId: string; reservationId: string; paymentId: string }): Promise<void> {
    return this.store.link(input);
  }

  async notifyPaid(input: {
    guestId: string;
    reservationId: string;
    paymentId: string;
    serviceName: string | null;
    therapistName: string | null;
    startsAt: string;
    amountCents: number;
    paymentReference: string | null;
  }): Promise<PaymentNotices> {
    const guest = await this.store.findGuest(input.guestId);
    if (!guest || !this.notifier) {
      return { email: 'skipped', whatsapp: 'skipped' };
    }
    const text = paidMessage(input);
    const email = await this.sendOnce(guest.id, input, 'email', () =>
      this.notifier!.email(guest.email, 'Tu pago en AniClare quedó registrado', text),
    );
    const whatsapp = await this.sendOnce(guest.id, input, 'whatsapp', () => this.notifier!.whatsapp(guest.phoneE164, text));
    return { email, whatsapp };
  }

  private async sendOnce(
    guestId: string,
    input: { reservationId: string; paymentId: string },
    channel: 'email' | 'whatsapp',
    send: () => Promise<NoticeStatus>,
  ): Promise<NoticeStatus> {
    if (await this.store.notificationSent(input.reservationId, channel)) {
      return 'sent';
    }
    const status = await send();
    await this.store.recordNotification({
      guestId,
      reservationId: input.reservationId,
      paymentId: input.paymentId,
      channel,
      status,
    });
    return status;
  }
}

function toView(guest: GuestProfile & { id: string }): GuestView {
  return {
    id: guest.id,
    givenName: guest.givenName,
    familyName: guest.familyName,
    phone: guest.phoneE164,
    email: guest.email,
  };
}

function paidMessage(input: {
  serviceName: string | null;
  therapistName: string | null;
  startsAt: string;
  amountCents: number;
  paymentReference: string | null;
}): string {
  const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(input.amountCents / 100);
  const when = new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Mexico_City',
  }).format(new Date(input.startsAt));
  return [
    'Pago realizado',
    input.serviceName || 'Cita',
    input.therapistName || '',
    when,
    `Monto ${amount}`,
    input.paymentReference ? `Referencia ${input.paymentReference}` : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}
