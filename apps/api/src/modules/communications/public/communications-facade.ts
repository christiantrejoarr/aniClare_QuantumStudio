import { ConfigService } from '@nestjs/config';
import { CommunicationsError } from '../domain/communication-error';
import { MailDispatch } from '../infrastructure/mail-dispatch';
import { N8nDispatch, ReceiptAutomation } from '../infrastructure/n8n-dispatch';
import { CommunicationsStore } from '../infrastructure/persistence/communications-store';
import { WhatsappDispatch } from '../infrastructure/whatsapp-dispatch';

export type NoticeStatus = 'sent' | 'failed' | 'skipped';

export interface CommunicationSettings {
  senderEmail: string;
  senderPhone: string;
  emailReady: boolean;
  whatsappReady: boolean;
}

export interface PaymentReceipt {
  reservationId: string;
  toEmail: string;
  toPhone: string;
  serviceName: string | null;
  therapistName: string | null;
  startsAt: string;
  amountCents: number;
  paymentReference: string | null;
}

export interface ReceiptNotices {
  email: NoticeStatus;
  whatsapp: NoticeStatus;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const whatsappDeliveryEnabled = false;

export class CommunicationsFacade {
  constructor(
    private readonly store: CommunicationsStore,
    private readonly mail: MailDispatch,
    private readonly whatsapp: WhatsappDispatch,
    private readonly automation: N8nDispatch,
  ) {}

  async settings(): Promise<CommunicationSettings> {
    const sender = await this.store.sender();
    const automated = this.automation.ready();
    return {
      senderEmail: sender.email,
      senderPhone: nationalPhone(sender.phoneE164),
      emailReady: sender.email.length > 0 && (automated || this.mail.ready()),
      whatsappReady: whatsappDeliveryEnabled && sender.phoneE164.length > 0 && (automated || this.whatsapp.ready()),
    };
  }

  async saveSender(input: { senderEmail?: string; senderPhone?: string }): Promise<CommunicationSettings> {
    const email = (input.senderEmail ?? '').trim().toLowerCase();
    const phoneE164 = mexicanPhone(input.senderPhone);
    if (!emailPattern.test(email) || email.length > 160) {
      throw new CommunicationsError('INVALID_SENDER', 'Escribe un correo emisor válido.');
    }
    await this.store.saveSender({ email, phoneE164 });
    return this.settings();
  }

  async deliverReceipt(receipt: PaymentReceipt): Promise<ReceiptNotices> {
    const sender = await this.store.sender();
    if (this.automation.ready()) {
      return this.deliverAutomation(receipt, receiptCard(sender, receipt));
    }
    const text = receiptText(receipt);
    const email = await this.deliverChannel(receipt.reservationId, 'email', async () => {
      if (!sender.email || !receipt.toEmail) {
        return 'skipped';
      }
      if (!this.mail.ready()) {
        return 'skipped';
      }
      return this.mail.send(sender.email, receipt.toEmail, 'Tu pago en AniClare quedó registrado', text);
    });
    const whatsapp = await this.deliverChannel(receipt.reservationId, 'whatsapp', async () => {
      if (!sender.phoneE164 || !receipt.toPhone) {
        return 'skipped';
      }
      if (!this.whatsapp.ready()) {
        return 'skipped';
      }
      return this.whatsapp.send(receipt.toPhone, text);
    });
    return { email, whatsapp };
  }

  async sendProbe(): Promise<ReceiptNotices> {
    const sender = await this.store.sender();
    if (!sender.email || (whatsappDeliveryEnabled && !sender.phoneE164)) {
      throw new CommunicationsError('INVALID_SENDER', 'Guarda el correo emisor antes de la prueba.');
    }
    if (this.automation.ready()) {
      const sample = receiptCard(sender, {
        reservationId: 'probe',
        toEmail: sender.email,
        toPhone: sender.phoneE164,
        serviceName: 'Cita de prueba',
        therapistName: 'AniClare',
        startsAt: new Date().toISOString(),
        amountCents: 0,
        paymentReference: 'prueba',
      });
      const status = await this.automation.send(sample);
      return { email: status, whatsapp: status };
    }
    const text = 'Comprobante de prueba de AniClare. Este mensaje confirma el correo y el WhatsApp emisores.';
    const email = !this.mail.ready() ? 'skipped' : await this.mail.send(sender.email, sender.email, 'Prueba de AniClare', text);
    const whatsapp = !this.whatsapp.ready() ? 'skipped' : await this.whatsapp.send(sender.phoneE164, text);
    return { email, whatsapp };
  }

  private async deliverAutomation(receipt: PaymentReceipt, payload: ReceiptAutomation): Promise<ReceiptNotices> {
    const emailAlready = (await this.store.deliveryStatus(receipt.reservationId, 'email')) === 'sent';
    const whatsappAlready = (await this.store.deliveryStatus(receipt.reservationId, 'whatsapp')) === 'sent';
    if (emailAlready && whatsappAlready) {
      return { email: 'sent', whatsapp: 'sent' };
    }
    const status = !payload.toEmail && !payload.toPhone ? 'skipped' : await this.automation.send(payload);
    const email = payload.toEmail ? status : 'skipped';
    const whatsapp = whatsappDeliveryEnabled && payload.toPhone ? status : 'skipped';
    await this.store.recordDelivery({ reservationId: receipt.reservationId, channel: 'email', status: email });
    await this.store.recordDelivery({ reservationId: receipt.reservationId, channel: 'whatsapp', status: whatsapp });
    return { email, whatsapp };
  }

  private async deliverChannel(
    reservationId: string,
    channel: 'email' | 'whatsapp',
    send: () => Promise<NoticeStatus>,
  ): Promise<NoticeStatus> {
    if ((await this.store.deliveryStatus(reservationId, channel)) === 'sent') {
      return 'sent';
    }
    const status = await send();
    await this.store.recordDelivery({ reservationId, channel, status });
    return status;
  }
}

export function communicationsFacade(store: CommunicationsStore, config: ConfigService): CommunicationsFacade {
  return new CommunicationsFacade(store, new MailDispatch(config), new WhatsappDispatch(config), new N8nDispatch(config));
}

function mexicanPhone(value: string | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  const national = digits.startsWith('52') && digits.length === 12 ? digits.slice(2) : digits;
  if (!/^[1-9]\d{9}$/.test(national)) {
    throw new CommunicationsError('INVALID_SENDER', 'El número emisor necesita 10 dígitos de México.');
  }
  return `+52${national}`;
}

function nationalPhone(phoneE164: string): string {
  return phoneE164.startsWith('+52') ? phoneE164.slice(3) : phoneE164;
}

function receiptCard(sender: { email: string; phoneE164: string }, receipt: PaymentReceipt): ReceiptAutomation {
  const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(receipt.amountCents / 100);
  const { day, time, whenLabel } = mexicoStamp(receipt.startsAt);
  const serviceName = receipt.serviceName || 'Cita';
  const therapistName = receipt.therapistName || '';
  const reference = receipt.paymentReference || '';
  const title = `FELICIDADES TU CITA FUE APARTADA EL DÍA ${day} A LAS ${time}`;
  const text = [title, '', 'PAGO REALIZADO', serviceName, therapistName, whenLabel, `Monto ${amount}`, reference ? `Referencia ${reference}` : '']
    .filter((line) => line.length > 0)
    .join('\n');
  return {
    senderEmail: sender.email,
    senderPhone: sender.phoneE164,
    toEmail: receipt.toEmail,
    toPhone: receipt.toPhone,
    serviceName,
    therapistName,
    day,
    time,
    whenLabel,
    amount,
    reference,
    title,
    text,
  };
}

function mexicoStamp(iso: string): { day: string; time: string; whenLabel: string } {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const whenLabel = new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Mexico_City',
  }).format(date);
  return { day: `${pick('day')}/${pick('month')}/${pick('year')}`, time: `${pick('hour')}:${pick('minute')}`, whenLabel };
}

function receiptText(receipt: PaymentReceipt): string {
  const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(receipt.amountCents / 100);
  const when = new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Mexico_City',
  }).format(new Date(receipt.startsAt));
  return ['Pago realizado', receipt.serviceName || 'Cita', receipt.therapistName || '', when, `Monto ${amount}`, receipt.paymentReference ? `Referencia ${receipt.paymentReference}` : '']
    .filter((line) => line.length > 0)
    .join('\n');
}
