import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import {
  IonButton,
  IonContent,
  IonDatetime,
  IonHeader,
  IonItem,
  IonLabel,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { BookingApi, OpenDay, ReservationView } from '../core/booking-api';
import { CatalogApi } from '../core/catalog-api';
import { formatPesos, SpaService, SpaTherapist } from '../core/catalog';
import { forgetGuest, savedGuest } from '../core/guest-id';
import { GuestForm } from '../guest/guest-form';
import { LiveUpdates } from '../core/live-updates';
import { PaymentsApi } from '../core/payments-api';
import { TherapistApi } from '../core/therapist-api';
import { handReceipt, ReceiptCard, receiptCaption, renderReceipt, ShareChannel } from './receipt-share';

@Component({
  selector: 'app-reserve',
  templateUrl: 'reserve.page.html',
  styleUrls: ['reserve.page.scss'],
  imports: [
    DatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonItem,
    IonLabel,
    IonSelect,
    IonSelectOption,
    IonDatetime,
    IonButton,
    IonNote,
    GuestForm,
  ],
})
export class ReservePage {
  private readonly api = inject(BookingApi);
  private readonly catalog = inject(CatalogApi);
  private readonly therapistApi = inject(TherapistApi);
  private readonly payments = inject(PaymentsApi);
  private readonly router = inject(Router);
  private stripeCheckout: StripeEmbedded | null = null;
  private holdingId: string | null = null;
  private holdGeneration = 0;
  readonly services = signal<SpaService[]>([]);
  readonly therapists = signal<SpaTherapist[]>([]);
  readonly formatPesos = formatPesos;
  readonly minStart = new Date().toISOString();
  readonly maxStart = addDays(new Date(), 60).toISOString();
  readonly serviceId = signal('');
  readonly therapistId = signal('');
  readonly startsAt = signal(defaultStart());
  readonly openDays = signal<OpenDay[]>([]);
  readonly calendarStamp = signal(0);
  readonly isDateEnabled = (iso: string): boolean => this.hoursFor(iso.slice(0, 10)).length > 0;
  readonly cardPayments = signal(false);
  readonly coverage = signal<'deposit' | 'full' | ''>('');
  readonly admitted = signal(savedGuest() !== null);
  readonly payOpen = signal(false);
  readonly payLoading = signal(false);
  readonly paid = signal(false);
  readonly payNotice = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly checkoutFailed = signal<string | null>(null);
  readonly confirmation = signal<ReservationView | null>(null);
  readonly shareOpen = signal(false);
  readonly sharePreview = signal<string | null>(null);
  readonly shareNote = signal<string | null>(null);
  readonly shareBusy = signal(false);
  private shareFile: File | null = null;
  private hoursRequest = 0;
  private styledDatetime: HTMLElement | null = null;

  constructor() {
    inject(LiveUpdates)
      .changes(['catalog', 'therapists', 'hours', 'reservations'])
      .subscribe(() => this.reloadChoices());
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe((event) => {
      const url = (event as NavigationEnd).urlAfterRedirects;
      if (url === '/reservar' || url.startsWith('/reservar?')) {
        this.startVisit();
      }
    });
  }

  ngAfterViewChecked(): void {
    const datetime = document.querySelector('ion-datetime');
    if (!(datetime instanceof HTMLElement) || datetime === this.styledDatetime) {
      return;
    }
    const root = datetime.shadowRoot;
    if (!root) {
      return;
    }
    const style = document.createElement('style');
    style.textContent = '.datetime-footer{display:none !important}';
    root.append(style);
    this.styledDatetime = datetime;
  }

  @HostListener('document:ionPopoverDidPresent', ['$event'])
  onTimePopover(event: Event): void {
    const popover = event.target;
    if (!(popover instanceof HTMLElement) || popover.querySelector('[aria-label="Select an hour"]') === null) {
      return;
    }
    popover.classList.add('aniclare-time');
    const hourColumn = popover.querySelector('ion-picker-column[aria-label="Select an hour"]');
    if (hourColumn instanceof HTMLElement && hourColumn.dataset['minutesWired'] !== 'true') {
      hourColumn.dataset['minutesWired'] = 'true';
      hourColumn.addEventListener('ionChange', () => this.applyMinuteChoices(hourColumn));
    }
    this.applyMinuteChoices(hourColumn);
    if (!popover.querySelector('.time-actions')) {
      const actions = document.createElement('div');
      actions.className = 'time-actions';
      actions.append(this.timeButton('Cancelar', 'time-cancel', () => void this.finishTime(popover, false)));
      actions.append(this.timeButton('Aceptar', 'time-accept', () => void this.finishTime(popover, true)));
      (popover.querySelector('.popover-viewport') ?? popover).append(actions);
    }
    popover.addEventListener('ionPopoverDidDismiss', () => this.revertTime(popover), { once: true });
  }

  ionViewWillEnter(): void {
    this.startVisit();
    this.reloadChoices();
    this.payments.checkoutConfig().subscribe({
      next: (config) => this.cardPayments.set(config.card),
      error: () => this.cardPayments.set(false),
    });
  }

  ionViewWillLeave(): void {
    void this.releaseHold();
  }

  selectedService(): SpaService | null {
    return this.services().find((service) => service.id === this.serviceId()) ?? null;
  }

  needsPayment(): boolean {
    const service = this.selectedService();
    return !!service && (service.depositCents > 0 || service.priceCents > 0);
  }

  canSubmit(): boolean {
    if (!this.serviceId() || !this.therapistId() || !this.slotOpen() || this.submitting()) {
      return false;
    }
    if (!this.needsPayment()) {
      return true;
    }
    const service = this.selectedService();
    const coverageReady = this.coverage() === 'deposit' || (this.coverage() === 'full' && !!service && service.priceCents > service.depositCents);
    if (!coverageReady) {
      return false;
    }
    return true;
  }

  private reloadChoices(): void {
    this.catalog.list().subscribe({
      next: (services) => {
        this.services.set(services);
        if (this.serviceId() && !services.some((service) => service.id === this.serviceId())) {
          this.serviceId.set('');
        }
        this.refreshHours();
      },
      error: () => this.errorMessage.set('No pudimos cargar el catálogo.'),
    });
    this.therapistApi.list().subscribe({
      next: (therapists) => {
        this.therapists.set(therapists);
        if (this.therapistId() && !therapists.some((therapist) => therapist.id === this.therapistId())) {
          this.therapistId.set('');
        }
        this.refreshHours();
      },
      error: () => this.errorMessage.set('No pudimos cargar a las terapeutas.'),
    });
  }

  onService(event: CustomEvent<{ value?: string }>): void {
    if (typeof event.detail.value === 'string') {
      this.serviceId.set(event.detail.value);
      this.coverage.set('');
      this.refreshHours();
    }
  }

  chooseCoverage(coverage: 'deposit' | 'full'): void {
    this.coverage.set(coverage);
    this.errorMessage.set(null);
  }

  admit(): void {
    this.admitted.set(true);
  }

  leaveReserve(): void {
    void this.router.navigate(['/home']);
  }

  closePay(): void {
    if (this.holdingId && !this.paid()) {
      void this.releaseHold();
      return;
    }
    this.payLoading.set(false);
    this.payOpen.set(false);
    this.stripeCheckout?.destroy();
    this.stripeCheckout = null;
  }

  onTherapist(event: CustomEvent<{ value?: string }>): void {
    if (typeof event.detail.value === 'string') {
      this.therapistId.set(event.detail.value);
      this.refreshHours();
    }
  }

  therapistName(id: string): string {
    return this.therapists().find((therapist) => therapist.id === id)?.name ?? 'Terapeuta';
  }

  private receiptCard(reservation: ReservationView): ReceiptCard {
    const stamp = mexicoStamp(reservation.startsAt);
    return {
      title: `FELICIDADES TU CITA FUE APARTADA EL DÍA ${stamp.day} A LAS ${stamp.time}`,
      serviceName: reservation.serviceName || 'Cita',
      therapistName: this.therapistName(reservation.therapistId),
      whenLabel: stamp.whenLabel,
      amount: formatPesos(reservation.depositAmountCents),
      folio: reservation.paymentReference || reservation.reservationId,
    };
  }

  private replaceShareFile(file: File | null): void {
    const current = this.sharePreview();
    if (current) {
      URL.revokeObjectURL(current);
    }
    this.shareFile = file;
    this.sharePreview.set(file ? URL.createObjectURL(file) : null);
  }

  hourValues(): string {
    const hours = [
      ...new Set(this.hoursFor(this.startsAt().slice(0, 10)).map((slot) => String(Number(slot.slice(0, 2))))),
    ];
    return hours.length > 0 ? hours.join(',') : '0';
  }

  minuteValues(): string {
    return this.minuteValuesFor(this.startsAt().slice(11, 13));
  }

  slotOpen(): boolean {
    const value = this.startsAt();
    return this.hoursFor(value.slice(0, 10)).includes(value.slice(11, 16));
  }

  onStart(event: CustomEvent<{ value?: string | string[] | null }>): void {
    const value = event.detail.value;
    if (typeof value !== 'string') {
      return;
    }
    const snapped = this.snapValue(value);
    if (snapped && snapped !== this.startsAt()) {
      this.startsAt.set(snapped);
    }
  }

  submit(): void {
    const guest = savedGuest();
    if (!guest) {
      this.admitted.set(false);
      return;
    }
    if (!this.canSubmit()) {
      this.errorMessage.set(this.needsPayment() ? 'Elige si pagas el anticipo o el total.' : 'Elige servicio, terapeuta y horario.');
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.checkoutFailed.set(null);
    this.paid.set(false);
    this.payNotice.set(null);
    void this.book(guest.id);
  }

  private dueCents(): number {
    const service = this.selectedService();
    if (!service) {
      return 0;
    }
    if (this.coverage() === 'full') {
      return service.priceCents;
    }
    return service.depositCents > 0 ? service.depositCents : service.priceCents;
  }

  private async book(customerId: string): Promise<void> {
    let created: ReservationView | null = null;
    try {
      if (this.needsPayment() && !this.cardPayments()) {
        this.errorMessage.set('Falta conectar la cuenta de Stripe para cobrar el anticipo o el total.');
        return;
      }
      if (this.needsPayment() && this.dueCents() < 1000) {
        this.errorMessage.set('Stripe cobra a partir de $10 MXN. Elige un anticipo o un total de al menos $10.');
        return;
      }
      const reservation = await firstValueFrom(
        this.api.create({
          customerId,
          serviceId: this.serviceId(),
          therapistId: this.therapistId(),
          startsAt: new Date(this.startsAt()).toISOString(),
          coverage: this.needsPayment() ? (this.coverage() === 'full' ? 'full' : 'deposit') : 'deposit',
          settlement: this.needsPayment() ? 'card' : 'transfer',
        }),
      );
      created = reservation;
      this.refreshHours();
      if (reservation.depositAmountCents <= 0) {
        this.confirmation.set(reservation);
        return;
      }
      const generation = ++this.holdGeneration;
      this.holdingId = reservation.reservationId;
      this.payLoading.set(true);
      this.payOpen.set(true);
      const session = await firstValueFrom(
        this.payments.checkout({ reservationId: reservation.reservationId, guestId: customerId }),
      );
      if (generation !== this.holdGeneration) {
        return;
      }
      await this.mountStripe(session.publishableKey, session.clientSecret, reservation, session.sessionId);
    } catch (error) {
      this.payLoading.set(false);
      if (created && !this.paid()) {
        this.holdingId = created.reservationId;
        await this.releaseHold();
      }
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.checkoutFailed.set(this.unpaidMessage(typeof message === 'string' ? message : null));
    } finally {
      this.submitting.set(false);
    }
  }

  scheduleAnother(): void {
    if (this.holdingId && !this.paid()) {
      void this.releaseHold();
    }
    forgetGuest();
    this.startVisit();
    void this.router.navigate(['/home']);
  }

  async openShare(): Promise<void> {
    const reservation = this.confirmation();
    if (!reservation || this.shareBusy()) {
      return;
    }
    this.shareBusy.set(true);
    this.shareNote.set(null);
    try {
      const card = this.receiptCard(reservation);
      const file = await renderReceipt(card);
      this.replaceShareFile(file);
      this.shareOpen.set(true);
    } catch {
      this.shareNote.set('No se pudo preparar la imagen del comprobante.');
      this.shareOpen.set(true);
    } finally {
      this.shareBusy.set(false);
    }
  }

  closeShare(): void {
    this.shareOpen.set(false);
    this.shareNote.set(null);
  }

  async shareReceipt(channel: ShareChannel | 'download'): Promise<void> {
    const reservation = this.confirmation();
    if (!reservation || this.shareBusy()) {
      return;
    }
    this.shareBusy.set(true);
    try {
      const card = this.receiptCard(reservation);
      const file = this.shareFile ?? (await renderReceipt(card));
      this.shareFile = file;
      const note = await handReceipt(channel, file, receiptCaption(card));
      this.shareNote.set(note || null);
    } catch {
      this.shareNote.set('No se pudo compartir el comprobante.');
    } finally {
      this.shareBusy.set(false);
    }
  }

  private startVisit(): void {
    this.closeShare();
    this.replaceShareFile(null);
    this.confirmation.set(null);
    this.paid.set(false);
    this.checkoutFailed.set(null);
    this.payNotice.set(null);
    this.payLoading.set(false);
    this.payOpen.set(false);
    this.stripeCheckout?.destroy();
    this.stripeCheckout = null;
    this.admitted.set(savedGuest() !== null);
  }

  private unpaidMessage(message: string | null): string {
    const detail = message ?? 'No pudimos completar el pago.';
    return `${detail} La cita no quedó registrada.`;
  }

  private async failCheckout(message: string): Promise<void> {
    if (this.holdingId && !this.paid()) {
      await this.releaseHold();
    }
    this.confirmation.set(null);
    this.paid.set(false);
    this.checkoutFailed.set(message);
  }

  private async releaseHold(): Promise<void> {
    const id = this.holdingId;
    this.holdingId = null;
    this.holdGeneration += 1;
    this.payLoading.set(false);
    this.payOpen.set(false);
    this.stripeCheckout?.destroy();
    this.stripeCheckout = null;
    if (!id || this.paid()) {
      return;
    }
    try {
      await firstValueFrom(this.api.cancel(id));
    } catch {
      // The server already releases the slot when Stripe rejects the charge.
    }
    this.refreshHours();
  }

  private async mountStripe(
    publishableKey: string,
    clientSecret: string,
    reservation: ReservationView,
    sessionId: string,
  ): Promise<void> {
    const generation = this.holdGeneration;
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (generation !== this.holdGeneration) {
      return;
    }
    const stripe = await loadStripe(publishableKey);
    if (generation !== this.holdGeneration) {
      return;
    }
    this.stripeCheckout?.destroy();
    this.stripeCheckout = await stripe.initEmbeddedCheckout({
      clientSecret,
      onComplete: () => {
        this.payments.confirmCheckout({ reservationId: reservation.reservationId, sessionId }).subscribe({
          next: (result) => {
            if (!result.paid) {
              void this.failCheckout('El pago no se completó. La cita no quedó registrada.');
              return;
            }
            this.holdingId = null;
            this.paid.set(true);
            this.checkoutFailed.set(null);
            this.payNotice.set(noticeText(result.notices));
            this.confirmation.set({ ...reservation, status: 'confirmed', depositStatus: 'paid' });
            this.closePay();
          },
          error: (error: HttpErrorResponse) => {
            const message = error.error?.message;
            void this.failCheckout(this.unpaidMessage(typeof message === 'string' ? message : null));
          },
        });
      },
    });
    this.stripeCheckout.mount('#stripe-checkout');
    this.watchStripeFrame(generation);
  }

  private watchStripeFrame(generation: number): void {
    const finish = () => {
      if (generation === this.holdGeneration) {
        this.payLoading.set(false);
      }
    };
    const host = document.getElementById('stripe-checkout');
    const bind = (frame: HTMLIFrameElement) => frame.addEventListener('load', finish, { once: true });
    const existing = host?.querySelector('iframe');
    if (existing instanceof HTMLIFrameElement) {
      bind(existing);
      return;
    }
    if (!host) {
      finish();
      return;
    }
    const observer = new MutationObserver(() => {
      const created = host.querySelector('iframe');
      if (created instanceof HTMLIFrameElement) {
        observer.disconnect();
        bind(created);
      }
    });
    observer.observe(host, { childList: true, subtree: true });
    window.setTimeout(() => {
      observer.disconnect();
      finish();
    }, 12000);
  }

  private timeButton(label: string, className: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return button;
  }

  private async finishTime(popover: HTMLElement, accept: boolean): Promise<void> {
    const datetime = this.timeControl();
    if (accept) {
      popover.dataset['confirmed'] = 'true';
      await datetime?.confirm(false);
    } else {
      await datetime?.cancel(false);
    }
    try {
      await (popover as TimePopover).dismiss();
    } catch {
      // The overlay can already be closed when the hour is confirmed.
    }
  }

  private revertTime(popover: HTMLElement): void {
    if (popover.dataset['confirmed'] === 'true') {
      popover.dataset['confirmed'] = '';
      return;
    }
    void this.timeControl()?.cancel(false);
  }

  private timeControl(): TimeDatetime | null {
    const datetime = document.querySelector('ion-datetime');
    return datetime instanceof HTMLElement ? (datetime as TimeDatetime) : null;
  }

  private refreshHours(): void {
    const serviceId = this.serviceId();
    const therapistId = this.therapistId();
    if (!serviceId || !therapistId) {
      return;
    }
    const from = formatDay(new Date());
    const to = formatDay(addDays(new Date(), 60));
    const request = ++this.hoursRequest;
    this.api.availability(therapistId, serviceId, from, to).subscribe({
      next: (days) => {
        if (request !== this.hoursRequest) {
          return;
        }
        this.openDays.set(days);
        const snapped = this.snapValue(this.startsAt()) ?? this.firstOpen(this.startsAt());
        if (snapped) {
          this.startsAt.set(snapped);
        }
        this.calendarStamp.update((stamp) => stamp + 1);
      },
      error: () => {
        if (request !== this.hoursRequest) {
          return;
        }
        this.openDays.set([]);
        this.calendarStamp.set(0);
        this.errorMessage.set('No pudimos consultar los horarios libres.');
      },
    });
  }

  private applyMinuteChoices(hourColumn: Element | null): void {
    const datetime = this.timeControl();
    if (!datetime) {
      return;
    }
    const selected = hourColumn instanceof HTMLElement ? Number((hourColumn as HourColumn).value) : Number.NaN;
    const hour = Number.isFinite(selected) ? String(selected).padStart(2, '0') : this.startsAt().slice(11, 13);
    datetime.minuteValues = this.minuteValuesFor(hour);
  }

  private minuteValuesFor(hour: string): string {
    const normalized = hour.padStart(2, '0');
    const minutes = this.hoursFor(this.startsAt().slice(0, 10))
      .filter((slot) => slot.slice(0, 2) === normalized)
      .map((slot) => String(Number(slot.slice(3, 5))));
    return minutes.length > 0 ? minutes.join(',') : '0';
  }

  private hoursFor(day: string): string[] {
    return this.openDays().find((item) => item.date === day)?.hours ?? [];
  }

  private snapValue(value: string): string | null {
    const slots = this.hoursFor(value.slice(0, 10));
    if (slots.length === 0) {
      return null;
    }
    const picked = value.slice(11, 16);
    if (slots.includes(picked)) {
      return value;
    }
    const target = Number(picked.slice(0, 2)) * 60 + Number(picked.slice(3, 5));
    let nearest = slots[0];
    let distance = Number.POSITIVE_INFINITY;
    for (const slot of slots) {
      const minute = Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5));
      const gap = Math.abs(minute - target);
      if (gap < distance) {
        nearest = slot;
        distance = gap;
      }
    }
    return value.replace(/T\d{2}:\d{2}/, `T${nearest}`);
  }

  private firstOpen(current: string): string | null {
    const next = this.openDays().find((day) => day.hours.length > 0);
    if (!next) {
      return null;
    }
    const offset = current.slice(19) || '-06:00';
    return `${next.date}T${next.hours[0]}:00${offset}`;
  }
}

function mexicoStamp(iso: string): { day: string; time: string; whenLabel: string } {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = read('weekday').replace('.', '');
  const month = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', month: 'short' })
    .format(date)
    .replace('.', '');
  const clock = `${read('hour')}:${read('minute')}`;
  return {
    day: `${read('day')}/${read('month')}/${read('year')}`,
    time: clock,
    whenLabel: `${weekday} ${Number(read('day'))} ${month}, ${clock}`,
  };
}

interface StripeEmbedded {
  mount: (selector: string) => void;
  destroy: () => void;
}

interface StripeFactory {
  initEmbeddedCheckout: (options: { clientSecret: string; onComplete?: () => void }) => Promise<StripeEmbedded>;
}

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeFactory;
  }
}

function loadStripe(publishableKey: string): Promise<StripeFactory> {
  if (window.Stripe) {
    return Promise.resolve(window.Stripe(publishableKey));
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.onload = () => {
      if (window.Stripe) {
        resolve(window.Stripe(publishableKey));
      } else {
        reject(new Error('Stripe no cargó.'));
      }
    };
    script.onerror = () => reject(new Error('Stripe no cargó.'));
    document.head.append(script);
  });
}

function noticeText(notices: { email: string; whatsapp: string } | null): string {
  if (notices?.email === 'sent') {
    return 'Pago realizado. Te enviamos la confirmación por correo.';
  }
  if (notices?.email === 'failed') {
    return 'Pago realizado. El correo no se pudo enviar.';
  }
  return 'Pago realizado. El correo se envía cuando la automatización está activa.';
}

interface TimePopover extends HTMLElement {
  dismiss: () => Promise<boolean>;
}

interface HourColumn extends HTMLElement {
  value?: number | string;
}

interface TimeDatetime extends HTMLElement {
  minuteValues?: string;
  confirm: (closeParent?: boolean) => Promise<void>;
  cancel: (closeParent?: boolean) => Promise<void>;
}

function addDays(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function formatDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function defaultStart(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return toLocalIso(date);
}

function toLocalIso(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00${offset}`;
}
