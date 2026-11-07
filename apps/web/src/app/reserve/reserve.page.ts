import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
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
import { savedGuest } from '../core/guest-id';
import { GuestForm } from '../guest/guest-form';
import { LiveUpdates } from '../core/live-updates';
import { PaymentInstructions, PaymentsApi } from '../core/payments-api';
import { TherapistApi } from '../core/therapist-api';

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
  readonly instructions = signal<PaymentInstructions | null>(null);
  readonly cardPayments = signal(false);
  readonly coverage = signal<'deposit' | 'full' | ''>('');
  readonly paymentMethod = signal<'transfer' | 'card' | ''>('');
  readonly copyMessage = signal<string | null>(null);
  readonly admitted = signal(savedGuest() !== null);
  readonly payOpen = signal(false);
  readonly paid = signal(false);
  readonly payNotice = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly confirmation = signal<ReservationView | null>(null);
  private hoursRequest = 0;
  private styledDatetime: HTMLElement | null = null;

  constructor() {
    inject(LiveUpdates)
      .changes(['catalog', 'therapists', 'hours', 'reservations'])
      .subscribe(() => this.reloadChoices());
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
    this.admitted.set(savedGuest() !== null);
    this.reloadChoices();
    this.payments.instructions().subscribe({
      next: (instructions) => this.instructions.set(instructions),
      error: () => this.instructions.set({ available: false, bankName: '', holderName: '', clabe: '' }),
    });
    this.payments.checkoutConfig().subscribe({
      next: (config) => this.cardPayments.set(config.card),
      error: () => this.cardPayments.set(false),
    });
  }

  ionViewWillLeave(): void {
    this.stripeCheckout?.destroy();
    this.stripeCheckout = null;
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
    if (this.paymentMethod() === 'card') {
      return true;
    }
    return this.paymentMethod() === 'transfer' && this.instructions()?.available === true;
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
      this.paymentMethod.set('');
      this.copyMessage.set(null);
      this.refreshHours();
    }
  }

  chooseCoverage(coverage: 'deposit' | 'full'): void {
    this.coverage.set(coverage);
    this.errorMessage.set(null);
  }

  chooseTransfer(): void {
    this.paymentMethod.set('transfer');
    this.errorMessage.set(null);
  }

  chooseCard(): void {
    this.paymentMethod.set('card');
    this.errorMessage.set(null);
  }

  admit(): void {
    this.admitted.set(true);
  }

  leaveReserve(): void {
    void this.router.navigate(['/home']);
  }

  closePay(): void {
    this.payOpen.set(false);
    this.stripeCheckout?.destroy();
    this.stripeCheckout = null;
  }

  async copyClabe(): Promise<void> {
    const clabe = this.instructions()?.clabe;
    if (!clabe) {
      return;
    }
    await navigator.clipboard.writeText(clabe);
    this.copyMessage.set('CLABE copiada.');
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
      this.errorMessage.set(this.needsPayment() ? 'Elige cuánto pagar y la forma de pago.' : 'Elige servicio, terapeuta y horario.');
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.paid.set(false);
    this.payNotice.set(null);
    void this.book(guest.id);
  }

  private async book(customerId: string): Promise<void> {
    try {
      if (this.paymentMethod() === 'card' && !this.cardPayments()) {
        this.payOpen.set(true);
        this.payNotice.set('Tarjeta, Apple Pay y OXXO se cobran con Stripe. Falta configurar las llaves del cobro.');
        return;
      }
      const reservation = await firstValueFrom(
        this.api.create({
          customerId,
          serviceId: this.serviceId(),
          therapistId: this.therapistId(),
          startsAt: new Date(this.startsAt()).toISOString(),
          coverage: this.needsPayment() ? (this.coverage() === 'full' ? 'full' : 'deposit') : 'deposit',
          settlement: this.paymentMethod() === 'card' ? 'card' : 'transfer',
        }),
      );
      this.confirmation.set(reservation);
      this.refreshHours();
      if (this.paymentMethod() === 'card' && reservation.depositAmountCents > 0) {
        this.payOpen.set(true);
        const session = await firstValueFrom(
          this.payments.checkout({ reservationId: reservation.reservationId, guestId: customerId }),
        );
        await this.mountStripe(session.publishableKey, session.clientSecret, reservation.reservationId, session.sessionId);
      }
    } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.errorMessage.set(typeof message === 'string' ? message : 'No pudimos completar la reserva.');
      this.payNotice.set(typeof message === 'string' ? message : null);
    } finally {
      this.submitting.set(false);
    }
  }

  private async mountStripe(publishableKey: string, clientSecret: string, reservationId: string, sessionId: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stripe = await loadStripe(publishableKey);
    this.stripeCheckout?.destroy();
    this.stripeCheckout = await stripe.initEmbeddedCheckout({
      clientSecret,
      onComplete: () => {
        this.payments.confirmCheckout({ reservationId, sessionId }).subscribe({
          next: (result) => {
            this.paid.set(result.paid);
            this.payNotice.set(
              result.paid
                ? noticeText(result.notices)
                : 'El pago sigue pendiente. Si elegiste OXXO, la cita se confirma cuando se cobre el voucher.',
            );
            if (result.paid) {
              this.confirmation.update((current) => (current ? { ...current, status: 'confirmed', depositStatus: 'paid' } : current));
            }
          },
          error: (error: HttpErrorResponse) => {
            const message = error.error?.message;
            this.payNotice.set(typeof message === 'string' ? message : 'No pudimos confirmar el pago.');
          },
        });
      },
    });
    this.stripeCheckout.mount('#stripe-checkout');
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
  if (notices?.email === 'sent' && notices.whatsapp === 'sent') {
    return 'Pago realizado. Te enviamos la confirmación por correo y WhatsApp.';
  }
  if (notices?.email === 'sent') {
    return 'Pago realizado. Te enviamos la confirmación por correo. WhatsApp no quedó enviado.';
  }
  if (notices?.whatsapp === 'sent') {
    return 'Pago realizado. Te enviamos la confirmación por WhatsApp. El correo no quedó enviado.';
  }
  return 'Pago realizado. El correo y WhatsApp se envían cuando esas cuentas estén configuradas.';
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
