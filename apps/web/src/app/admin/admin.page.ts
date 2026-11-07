import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { addIcons } from 'ionicons';
import { eyeOffOutline, eyeOutline, pencilOutline, trashOutline } from 'ionicons/icons';
import { concat, forkJoin, Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import {
  AdminApi,
  AdminSession,
  AdminTherapist,
  AdminUser,
  ManagedService,
  PaymentTransaction,
  PayoutAccount,
  SpecialDay,
  WorkingHours,
  WorkingHoursDraft,
} from '../core/admin-api';
import { ReservationView } from '../core/booking-api';
import { formatPesos } from '../core/catalog';
import { LiveUpdates } from '../core/live-updates';

interface ServiceDraft {
  id: string;
  name: string;
  description: string;
  durationMinutes: string;
  pricePesos: string;
  depositPesos: string;
  active: boolean;
  editing: boolean;
  saving: boolean;
  message: string | null;
}

interface UserDraft {
  id: string;
  username: string;
  role: 'admin' | 'staff';
  password: string;
  passwordVisible: boolean;
  editing: boolean;
  saving: boolean;
  message: string | null;
}

interface TherapistDraft {
  id: string;
  givenName: string;
  familyName: string;
  editing: boolean;
  saving: boolean;
  message: string | null;
}

type DeleteTarget =
  | { kind: 'service'; draft: ServiceDraft }
  | { kind: 'user'; draft: UserDraft }
  | { kind: 'therapist'; draft: TherapistDraft };

type Section = 'reservas' | 'servicios' | 'terapeutas' | 'horas' | 'usuarios' | 'pagos';

const sectionOrder: Section[] = ['reservas', 'servicios', 'terapeutas', 'horas', 'usuarios', 'pagos'];

const transactionStatus: Record<PaymentTransaction['status'], string> = {
  pending: 'Pendiente',
  paid: 'Pagada',
  failed: 'Rechazada',
  cancelled: 'Cancelada',
};

const weekdayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const monthNames = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const statusLabel: Record<ReservationView['status'], string> = {
  pending_payment: 'Esperando anticipo',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
  expired: 'Apartado vencido',
  attended: 'Atendida',
};

@Component({
  selector: 'app-admin',
  templateUrl: 'admin.page.html',
  styleUrls: ['admin.page.scss'],
  imports: [
    DatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButton,
    IonInput,
    IonIcon,
    IonTextarea,
    IonToggle,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
})
export class AdminPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);

  readonly formatPesos = formatPesos;
  readonly transactionStatus = transactionStatus;
  readonly statusLabel = statusLabel;
  readonly calendarWeekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  readonly authenticated = signal(false);
  readonly username = signal('');
  readonly password = signal('');
  readonly loginPasswordVisible = signal(false);
  readonly calendarShift = signal(0);
  readonly section = signal<Section>('reservas');
  readonly sectionSlide = signal('');
  readonly dragging = signal(false);
  readonly dragX = signal(0);
  private pointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerStartAt = 0;
  private pointerAxis: 'undecided' | 'x' | 'y' = 'undecided';
  readonly reservations = signal<ReservationView[]>([]);
  readonly drafts = signal<ServiceDraft[]>([]);
  readonly users = signal<UserDraft[]>([]);
  readonly therapists = signal<TherapistDraft[]>([]);
  readonly newGivenName = signal('');
  readonly newFamilyName = signal('');
  readonly therapistMessage = signal<string | null>(null);
  readonly hours = signal<WorkingHours | null>(null);
  readonly hoursSaving = signal(false);
  readonly hoursMessage = signal<string | null>(null);
  readonly newNote = signal<ServiceDraft | null>(null);
  readonly newUsername = signal('');
  readonly newPassword = signal('');
  readonly newPasswordConfirm = signal('');
  readonly newPasswordVisible = signal(false);
  readonly confirmPasswordVisible = signal(false);
  readonly newAdministrator = signal(false);
  readonly administrator = signal(false);
  readonly userMessage = signal<string | null>(null);
  readonly payoutBank = signal('');
  readonly payoutHolder = signal('');
  readonly payoutClabe = signal('');
  readonly payoutMessage = signal<string | null>(null);
  readonly payoutSaving = signal(false);
  readonly transactions = signal<PaymentTransaction[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly loading = signal(false);
  readonly busyReservation = signal<string | null>(null);
  readonly confirmOpen = signal(false);
  private readonly deleteTarget = signal<DeleteTarget | null>(null);

  constructor() {
    addIcons({ eyeOffOutline, eyeOutline, pencilOutline, trashOutline });
    inject(LiveUpdates)
      .changes(['reservations', 'catalog', 'therapists', 'hours', 'users'])
      .subscribe(() => {
        if (this.authenticated()) {
          this.load(true);
        }
      });
  }

  ionViewWillEnter(): void {
    if (!this.api.token()) {
      this.authenticated.set(false);
      return;
    }
    this.authenticated.set(true);
    this.load();
  }

  onUsername(event: { detail: { value?: string | number | null } }): void {
    this.username.set(String(event.detail.value ?? ''));
  }

  onPassword(event: { detail: { value?: string | number | null } }): void {
    this.password.set(String(event.detail.value ?? ''));
  }

  enter(): void {
    const username = this.username().trim();
    const password = this.password();
    if (!username || !password) {
      this.errorMessage.set('Escribe usuario y contraseña.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.api.openSession(username, password).subscribe({
      next: (session: AdminSession) => {
        this.api.remember(session.token);
        this.password.set('');
        this.loginPasswordVisible.set(false);
        this.authenticated.set(true);
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.api.forget();
        this.errorMessage.set(
          error.status === 401 ? 'Usuario o contraseña incorrectos.' : this.readError(error, 'No pudimos entrar al panel.'),
        );
      },
    });
  }

  leave(): void {
    this.cancelDelete();
    this.api.forget();
    this.authenticated.set(false);
    this.administrator.set(false);
    this.newAdministrator.set(false);
    this.loading.set(false);
    this.password.set('');
    this.loginPasswordVisible.set(false);
    this.newPassword.set('');
    this.newPasswordConfirm.set('');
    this.newPasswordVisible.set(false);
    this.confirmPasswordVisible.set(false);
    this.payoutBank.set('');
    this.payoutHolder.set('');
    this.payoutClabe.set('');
    this.payoutMessage.set(null);
    this.transactions.set([]);
    this.reservations.set([]);
    this.drafts.set([]);
    this.users.set([]);
    this.therapists.set([]);
    this.newNote.set(null);
    this.errorMessage.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirmOpen()) {
      this.cancelDelete();
    }
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
    this.confirmOpen.set(false);
  }

  acceptDelete(): void {
    const target = this.deleteTarget();
    this.deleteTarget.set(null);
    this.confirmOpen.set(false);
    if (!target) {
      return;
    }
    if (target.kind === 'service') {
      this.commitRemoveService(target.draft);
      return;
    }
    if (target.kind === 'user') {
      this.commitRemoveUser(target.draft);
      return;
    }
    this.commitRemoveTherapist(target.draft);
  }

  backHome(): void {
    void this.router.navigate(['/home']);
  }

  onPayout(field: 'bank' | 'holder' | 'clabe', event: { detail: { value?: string | number | null } }): void {
    const value = String(event.detail.value ?? '');
    if (field === 'bank') {
      this.payoutBank.set(value);
    } else if (field === 'holder') {
      this.payoutHolder.set(value);
    } else {
      this.payoutClabe.set(value.replace(/\D/g, '').slice(0, 18));
    }
    this.payoutMessage.set(null);
  }

  savePayout(): void {
    if (!this.administrator() || this.payoutSaving()) {
      return;
    }
    const account: PayoutAccount = {
      bankName: this.payoutBank().trim(),
      holderName: this.payoutHolder().trim(),
      clabe: this.payoutClabe().replace(/\D/g, ''),
    };
    this.payoutSaving.set(true);
    this.payoutMessage.set(null);
    this.api.savePayoutAccount(account).subscribe({
      next: (saved) => {
        this.payoutBank.set(saved.bankName);
        this.payoutHolder.set(saved.holderName);
        this.payoutClabe.set(saved.clabe);
        this.payoutSaving.set(false);
        this.payoutMessage.set('Cuenta de cobro guardada.');
      },
      error: (error: HttpErrorResponse) => {
        this.payoutSaving.set(false);
        if (this.expired(error)) {
          return;
        }
        this.payoutMessage.set(this.readError(error, 'No pudimos guardar la cuenta de cobro.'));
      },
    });
  }

  onSection(event: { detail: { value?: string | number } }): void {
    const value = event.detail.value;
    if (!isSection(value)) {
      return;
    }
    this.showSection(value);
  }

  onSectionPointerDown(event: PointerEvent): void {
    if (this.pointerId !== null || this.confirmOpen() || !this.mobileGesture(event) || this.interactiveTarget(event.target)) {
      return;
    }
    this.pointerId = event.pointerId;
    this.pointerStartX = event.clientX;
    this.pointerStartY = event.clientY;
    this.pointerStartAt = event.timeStamp;
    this.pointerAxis = 'undecided';
  }

  onSectionPointerMove(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    const dx = event.clientX - this.pointerStartX;
    const dy = event.clientY - this.pointerStartY;
    if (this.pointerAxis === 'undecided') {
      if (Math.hypot(dx, dy) < 12) {
        return;
      }
      this.pointerAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      if (this.pointerAxis === 'y') {
        this.pointerId = null;
        return;
      }
      if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      this.dragging.set(true);
    }
    this.dragX.set(this.resisted(dx));
  }

  onSectionPointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    const dx = event.clientX - this.pointerStartX;
    const elapsed = event.timeStamp - this.pointerStartAt;
    const horizontal = this.pointerAxis === 'x';
    this.pointerId = null;
    this.pointerAxis = 'undecided';
    this.dragging.set(false);
    this.dragX.set(0);
    if (!horizontal) {
      return;
    }
    const flick = elapsed < 280 && Math.abs(dx) > 28;
    if (Math.abs(dx) < 56 && !flick) {
      return;
    }
    this.stepSection(dx < 0 ? 1 : -1);
  }

  therapistName(id: string): string {
    const therapist = this.therapists().find((item) => item.id === id);
    return therapist ? this.personName(therapist) : 'Terapeuta';
  }

  personName(person: { givenName: string; familyName: string }): string {
    return [person.givenName.trim(), person.familyName.trim()].filter(Boolean).join(' ');
  }

  onDraft(
    draft: ServiceDraft,
    field: 'name' | 'description' | 'durationMinutes' | 'pricePesos' | 'depositPesos',
    event: { detail: { value?: string | number | null } },
  ): void {
    draft[field] = String(event.detail.value ?? '');
    draft.message = null;
  }

  onActive(draft: ServiceDraft, event: { detail: { checked: boolean } }): void {
    draft.active = event.detail.checked;
    draft.message = null;
    this.newNote.set({ ...draft });
  }

  onVisible(draft: ServiceDraft, event: { detail: { checked: boolean } }): void {
    if (!this.administrator() || event.detail.checked === draft.active || draft.saving) {
      return;
    }
    const previous = draft.active;
    draft.active = event.detail.checked;
    draft.message = null;
    const body = this.toBody(draft);
    if (!body) {
      draft.active = previous;
      this.drafts.set([...this.drafts()]);
      return;
    }
    draft.saving = true;
    this.drafts.set([...this.drafts()]);
    this.api.revise(draft.id, body).subscribe({
      next: (service) => this.applyService(draft, service, '', true),
      error: (error: HttpErrorResponse) => {
        draft.active = previous;
        this.failDraft(draft, error, 'No pudimos actualizar la visibilidad.', false);
      },
    });
  }

  canAttend(reservation: ReservationView): boolean {
    return reservation.status === 'pending_payment' || reservation.status === 'confirmed';
  }

  canCancel(reservation: ReservationView): boolean {
    return this.canAttend(reservation) || reservation.status === 'expired';
  }

  attend(reservation: ReservationView): void {
    this.changeReservation(reservation, 'attend');
  }

  cancelReservation(reservation: ReservationView): void {
    this.changeReservation(reservation, 'cancel');
  }

  toggleEdit(draft: ServiceDraft): void {
    draft.editing = !draft.editing;
    draft.message = null;
    this.drafts.set([...this.drafts()]);
  }

  startNote(): void {
    this.newNote.set({
      id: '',
      name: '',
      description: '',
      durationMinutes: '60',
      pricePesos: '',
      depositPesos: '',
      active: true,
      editing: true,
      saving: false,
      message: null,
    });
  }

  cancelNote(): void {
    this.newNote.set(null);
  }

  saveNew(): void {
    const draft = this.newNote();
    if (!draft) {
      return;
    }
    const body = this.toBody(draft);
    if (!body) {
      this.newNote.set({ ...draft });
      return;
    }
    draft.saving = true;
    this.newNote.set({ ...draft });
    this.api.createService(body).subscribe({
      next: (service) => {
        this.drafts.set([this.toDraft(service), ...this.drafts()]);
        this.newNote.set(null);
      },
      error: (error: HttpErrorResponse) => this.failDraft(draft, error, 'No pudimos crear el servicio.', true),
    });
  }

  removeService(draft: ServiceDraft): void {
    this.deleteTarget.set({ kind: 'service', draft });
    this.confirmOpen.set(true);
  }

  private commitRemoveService(draft: ServiceDraft): void {
    draft.saving = true;
    this.drafts.set([...this.drafts()]);
    this.api.removeService(draft.id).subscribe({
      next: () => this.drafts.set(this.drafts().filter((item) => item.id !== draft.id)),
      error: (error: HttpErrorResponse) => this.failDraft(draft, error, 'No pudimos borrar el servicio.', false),
    });
  }

  onNewAdministrator(event: { detail: { checked: boolean } }): void {
    this.newAdministrator.set(event.detail.checked);
    this.userMessage.set(null);
  }

  onNewUser(field: 'username' | 'password' | 'confirm', event: { detail: { value?: string | number | null } }): void {
    const value = String(event.detail.value ?? '');
    if (field === 'username') {
      this.newUsername.set(value);
    } else if (field === 'password') {
      this.newPassword.set(value);
    } else {
      this.newPasswordConfirm.set(value);
    }
    this.userMessage.set(null);
  }

  passwordsMatch(): boolean {
    const password = this.newPassword();
    return password.length >= 8 && password === this.newPasswordConfirm() && this.newUsername().trim().length >= 2;
  }

  passwordMismatch(): boolean {
    const confirm = this.newPasswordConfirm();
    return confirm.length > 0 && confirm !== this.newPassword();
  }

  showPassword(input: IonInput, which: 'login' | 'new' | 'confirm', event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const current = String(input.value ?? '');
    const visible = which === 'login' ? this.loginPasswordVisible : which === 'new' ? this.newPasswordVisible : this.confirmPasswordVisible;
    visible.update((value) => !value);
    queueMicrotask(() => {
      void input.getInputElement().then((element) => {
        element.value = current;
      });
    });
  }

  showDraftPassword(draft: UserDraft, input: IonInput, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    draft.passwordVisible = !draft.passwordVisible;
    const current = draft.password;
    this.users.set([...this.users()]);
    queueMicrotask(() => {
      void input.getInputElement().then((element) => {
        element.value = current;
      });
    });
  }

  createUser(): void {
    const username = this.newUsername().trim();
    const password = this.newPassword();
    if (username.length < 2 || password.length < 8) {
      this.userMessage.set('El usuario necesita al menos 2 caracteres y la contraseña 8.');
      return;
    }
    if (password !== this.newPasswordConfirm()) {
      this.userMessage.set('Las contraseñas no coinciden.');
      return;
    }
    this.api.createUser(username, password, this.administrator() && this.newAdministrator()).subscribe({
      next: (user) => {
        this.users.set([...this.users(), this.toUser(user)].sort((left, right) => left.username.localeCompare(right.username)));
        this.newUsername.set('');
        this.newPassword.set('');
        this.newPasswordConfirm.set('');
        this.newPasswordVisible.set(false);
        this.confirmPasswordVisible.set(false);
        this.newAdministrator.set(false);
        this.userMessage.set(user.role === 'admin' ? 'Cuenta administrador creada.' : 'Usuario creado.');
      },
      error: (error: HttpErrorResponse) => this.failMessage(error, 'No pudimos crear el usuario.'),
    });
  }

  onUser(draft: UserDraft, field: 'username' | 'password', event: { detail: { value?: string | number | null } }): void {
    draft[field] = String(event.detail.value ?? '');
    draft.message = null;
  }

  toggleUser(draft: UserDraft): void {
    draft.editing = !draft.editing;
    draft.password = '';
    draft.passwordVisible = false;
    draft.message = null;
    this.users.set([...this.users()]);
  }

  saveUser(draft: UserDraft): void {
    const username = draft.username.trim();
    if (username.length < 2 || (draft.password && draft.password.length < 8)) {
      draft.message = 'El usuario necesita al menos 2 caracteres. La contraseña nueva, 8.';
      this.users.set([...this.users()]);
      return;
    }
    draft.saving = true;
    this.users.set([...this.users()]);
    this.api.reviseUser(draft.id, username, draft.password || undefined).subscribe({
      next: (user) => {
        const next = this.toUser(user);
        next.message = user.username === this.username().trim()
          ? 'Si cambiaste tu usuario, entra de nuevo con el nombre nuevo.'
          : 'Usuario actualizado.';
        this.users.set(this.users().map((item) => (item.id === draft.id ? next : item)));
      },
      error: (error: HttpErrorResponse) => {
        if (this.expired(error)) {
          return;
        }
        draft.saving = false;
        draft.message = this.readError(error, 'No pudimos guardar el usuario.');
        this.users.set([...this.users()]);
      },
    });
  }

  removeUser(draft: UserDraft): void {
    this.deleteTarget.set({ kind: 'user', draft });
    this.confirmOpen.set(true);
  }

  private commitRemoveUser(draft: UserDraft): void {
    this.api.removeUser(draft.id).subscribe({
      next: () => this.users.set(this.users().filter((item) => item.id !== draft.id)),
      error: (error: HttpErrorResponse) => this.failMessage(error, 'No pudimos borrar el usuario.'),
    });
  }

  onNewTherapist(field: 'givenName' | 'familyName', event: { detail: { value?: string | number | null } }): void {
    const value = String(event.detail.value ?? '');
    if (field === 'givenName') {
      this.newGivenName.set(value);
    } else {
      this.newFamilyName.set(value);
    }
    this.therapistMessage.set(null);
  }

  createTherapist(): void {
    const givenName = this.newGivenName().trim();
    const familyName = this.newFamilyName().trim();
    if (givenName.length < 2 || familyName.length < 2) {
      this.therapistMessage.set('El nombre y el apellido necesitan al menos 2 caracteres.');
      return;
    }
    this.api.createTherapist(givenName, familyName).subscribe({
      next: (therapist) => {
        this.therapists.set(this.sortTherapists([...this.therapists(), this.toTherapist(therapist)]));
        this.newGivenName.set('');
        this.newFamilyName.set('');
        this.therapistMessage.set('Terapeuta dada de alta.');
      },
      error: (error: HttpErrorResponse) => this.failMessage(error, 'No pudimos dar de alta a la terapeuta.'),
    });
  }

  onTherapist(draft: TherapistDraft, field: 'givenName' | 'familyName', event: { detail: { value?: string | number | null } }): void {
    draft[field] = String(event.detail.value ?? '');
    draft.message = null;
  }

  toggleTherapist(draft: TherapistDraft): void {
    draft.editing = !draft.editing;
    draft.message = null;
    this.therapists.set([...this.therapists()]);
  }

  saveTherapist(draft: TherapistDraft): void {
    const givenName = draft.givenName.trim();
    const familyName = draft.familyName.trim();
    if (givenName.length < 2 || familyName.length < 2) {
      draft.message = 'El nombre y el apellido necesitan al menos 2 caracteres.';
      this.therapists.set([...this.therapists()]);
      return;
    }
    draft.saving = true;
    this.therapists.set([...this.therapists()]);
    this.api.reviseTherapist(draft.id, givenName, familyName).subscribe({
      next: (therapist) => {
        const next = this.toTherapist(therapist);
        next.message = 'Terapeuta actualizada.';
        this.therapists.set(this.sortTherapists(this.therapists().map((item) => (item.id === draft.id ? next : item))));
      },
      error: (error: HttpErrorResponse) => {
        if (this.expired(error)) {
          return;
        }
        draft.saving = false;
        draft.message = this.readError(error, 'No pudimos guardar a la terapeuta.');
        this.therapists.set([...this.therapists()]);
      },
    });
  }

  removeTherapist(draft: TherapistDraft): void {
    this.deleteTarget.set({ kind: 'therapist', draft });
    this.confirmOpen.set(true);
  }

  private commitRemoveTherapist(draft: TherapistDraft): void {
    this.api.removeTherapist(draft.id).subscribe({
      next: () => this.therapists.set(this.therapists().filter((item) => item.id !== draft.id)),
      error: (error: HttpErrorResponse) => this.failMessage(error, 'No pudimos dar de baja a la terapeuta.'),
    });
  }

  isSelf(draft: UserDraft): boolean {
    return draft.username === this.username().trim();
  }

  isProtected(draft: UserDraft): boolean {
    return draft.username.trim().toLowerCase() === 'admin';
  }

  roleLabel(draft: UserDraft): string {
    return draft.role === 'admin' ? 'Administrador' : 'Puede crear usuarios';
  }

  save(draft: ServiceDraft): void {
    const body = this.toBody(draft);
    if (!body) {
      return;
    }
    draft.saving = true;
    draft.message = null;
    this.drafts.set([...this.drafts()]);
    this.api.revise(draft.id, body).subscribe({
      next: (service) => {
        this.applyService(draft, service, 'Nota guardada. Las citas ya hechas conservan el servicio anterior.');
      },
      error: (error: HttpErrorResponse) => {
        if (error.status === 401) {
          this.leave();
          this.errorMessage.set('La sesión expiró. Entra de nuevo.');
          return;
        }
        draft.saving = false;
        draft.message = this.readError(error, 'No pudimos guardar el servicio.');
        this.drafts.set([...this.drafts()]);
      },
    });
  }

  onHoursTime(field: 'opensAt' | 'closesAt', event: { detail: { value?: string | number | null } }): void {
    const journal = this.hours();
    if (!journal || !this.administrator()) {
      return;
    }
    this.hours.set({ ...journal, [field]: String(event.detail.value ?? '').slice(0, 5) });
    this.hoursMessage.set(null);
  }

  shiftCalendars(amount: number): void {
    const next = this.calendarShift() + amount;
    if (next < -12 || next > 18) {
      return;
    }
    this.calendarShift.set(next);
  }

  serviceCalendars(): ServiceCalendar[] {
    const journal = this.hours();
    if (!journal) {
      return [];
    }
    const [year, month] = spaToday().split('-').map(Number);
    const start = addMonths(year, month - 1, this.calendarShift());
    return [0, 1].map((offset) => buildMonth(journal, addMonths(start.year, start.month, offset)));
  }

  weekendOn(journal: WorkingHours, day: 'saturday' | 'sunday'): boolean {
    return journal[day] && journal.allowWeekends;
  }

  onWeekend(day: 'saturday' | 'sunday', event: { detail: { checked: boolean } }): void {
    const journal = this.hours();
    if (!journal || this.hoursSaving() || !this.administrator()) {
      return;
    }
    if (typeof event.detail?.checked !== 'boolean') {
      return;
    }
    const checked = event.detail.checked;
    if (checked === this.weekendOn(journal, day)) {
      return;
    }
    const next = { ...journal, [day]: checked };
    next.allowWeekends = next.saturday || next.sunday;
    this.hours.set(next);
    this.hoursMessage.set(null);
  }

  toggleServiceDay(day: string): void {
    const journal = this.hours();
    if (!journal || this.hoursSaving() || !this.administrator() || day < spaToday()) {
      return;
    }
    const status = describeDay(journal, day);
    const special = specialOn(journal, day);
    this.hoursMessage.set(null);
    if (status.open && special?.kind === 'open' && !weekdayIsOpen(journal, weekdayIndex(day))) {
      this.hours.set({ ...journal, days: journal.days.filter((item) => item.day.slice(0, 10) !== day) });
      return;
    }
    if (status.open) {
      this.hours.set({ ...journal, allowHolidays: false, days: withHoliday(journal.days, day) });
      return;
    }
    if (special?.kind === 'half_day' && !journal.allowHalfDays) {
      this.hours.set({ ...journal, allowHalfDays: true });
      return;
    }
    const withoutThis = journal.days.filter((item) => item.day.slice(0, 10) !== day);
    if (describeDay({ ...journal, days: withoutThis }, day).open) {
      this.hours.set({ ...journal, days: withoutThis });
      return;
    }
    this.hours.set({ ...journal, days: withOpen(withoutThis, day) });
  }

  saveHours(): void {
    const journal = this.hours();
    if (!journal || this.hoursSaving() || !this.administrator()) {
      return;
    }
    this.hoursSaving.set(true);
    this.hoursMessage.set(null);
    const desired = journal.days.map(normalizeSpecial);
    this.api
      .saveWorkingHours(draftOf(journal))
      .pipe(
        switchMap((saved) => this.syncSpecials(saved, desired)),
        switchMap(() => this.api.workingHours()),
      )
      .subscribe({
        next: (saved) => {
          this.hours.set(saved);
          this.hoursSaving.set(false);
          this.hoursMessage.set('Días guardados. La agenda volvió a leer los horarios disponibles.');
        },
        error: (error: HttpErrorResponse) => this.failHours(error, 'No pudimos guardar los días libres.'),
      });
  }

  private syncSpecials(saved: WorkingHours, desired: SpecialDay[]): Observable<WorkingHours> {
    const current = saved.days.map(normalizeSpecial);
    const remove = current.filter((item) => !desired.some((next) => sameSpecial(item, next)));
    const add = desired.filter((item) => !current.some((prev) => sameSpecial(item, prev)));
    const steps = [
      ...remove.map((item) => this.api.removeSpecialDay(item.day)),
      ...add.map((item) =>
        this.api.addSpecialDay({
          day: item.day,
          kind: item.kind,
          opensAt: item.opensAt ?? undefined,
          closesAt: item.closesAt ?? undefined,
        }),
      ),
    ];
    return steps.length === 0 ? of(saved) : concat(...steps);
  }

  private failHours(error: HttpErrorResponse, fallback: string): void {
    this.hoursSaving.set(false);
    if (this.expired(error)) {
      return;
    }
    this.hoursMessage.set(this.readError(error, fallback));
  }

  private load(silent = false): void {
    if (!silent) {
      this.loading.set(true);
    }
    this.errorMessage.set(null);
    forkJoin({
      reservations: this.api.reservations(),
      services: this.api.services(),
      users: this.api.users(),
      therapists: this.api.therapists(),
      hours: this.api.workingHours(),
      profile: this.api.profile(),
    }).subscribe({
      next: ({ reservations, services, users, therapists, hours, profile }) => {
        this.username.set(profile.username);
        this.administrator.set(profile.administrator);
        this.reservations.set(reservations);
        this.drafts.set(services.map((service) => this.toDraft(service)));
        this.users.set(users.map((user) => this.toUser(user)));
        this.therapists.set(therapists.map((therapist) => this.toTherapist(therapist)));
        this.hours.set(hours);
        this.loading.set(false);
        if (profile.administrator) {
          this.loadPayments();
        }
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        if (error.status === 401) {
          this.leave();
          this.errorMessage.set('La sesión expiró. Entra de nuevo.');
          return;
        }
        this.errorMessage.set(this.readError(error, 'No pudimos abrir el panel.'));
      },
    });
  }

  private toDraft(service: ManagedService): ServiceDraft {
    return {
      id: service.id,
      name: service.name,
      description: service.description,
      durationMinutes: String(service.durationMinutes),
      pricePesos: String(service.priceCents / 100),
      depositPesos: String(service.depositCents / 100),
      active: service.active,
      saving: false,
      editing: false,
      message: null,
    };
  }

  private toUser(user: AdminUser): UserDraft {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      password: '',
      passwordVisible: false,
      editing: false,
      saving: false,
      message: null,
    };
  }

  private toTherapist(therapist: AdminTherapist): TherapistDraft {
    return {
      id: therapist.id,
      givenName: therapist.givenName,
      familyName: therapist.familyName,
      editing: false,
      saving: false,
      message: null,
    };
  }

  private sortTherapists(therapists: TherapistDraft[]): TherapistDraft[] {
    return therapists.sort((left, right) => this.personName(left).localeCompare(this.personName(right), 'es'));
  }

  private applyService(draft: ServiceDraft, service: ManagedService, message: string, keepEditing = false): void {
    const next = this.toDraft(service);
    next.message = message;
    next.editing = keepEditing && draft.editing;
    this.drafts.set(this.drafts().map((item) => (item.id === draft.id ? next : item)));
  }

  private changeReservation(reservation: ReservationView, action: 'attend' | 'cancel'): void {
    this.busyReservation.set(reservation.reservationId);
    const request =
      action === 'attend' ? this.api.attend(reservation.reservationId) : this.api.cancelReservation(reservation.reservationId);
    request.subscribe({
      next: (updated: ReservationView) => {
        this.reservations.set(
          this.reservations().map((item) => (item.reservationId === updated.reservationId ? updated : item)),
        );
        this.busyReservation.set(null);
      },
      error: (error: HttpErrorResponse) => {
        this.busyReservation.set(null);
        if (this.expired(error)) {
          return;
        }
        this.errorMessage.set(this.readError(error, 'No pudimos actualizar la reserva.'));
      },
    });
  }

  private failDraft(draft: ServiceDraft, error: HttpErrorResponse, fallback: string, isNew: boolean): void {
    if (this.expired(error)) {
      return;
    }
    draft.saving = false;
    draft.message = this.readError(error, fallback);
    if (isNew) {
      this.newNote.set({ ...draft });
      return;
    }
    this.drafts.set([...this.drafts()]);
  }

  private failMessage(error: HttpErrorResponse, fallback: string): void {
    if (this.expired(error)) {
      return;
    }
    this.userMessage.set(this.readError(error, fallback));
  }

  private expired(error: HttpErrorResponse): boolean {
    if (error.status !== 401) {
      return false;
    }
    this.leave();
    this.errorMessage.set('La sesión expiró. Entra de nuevo.');
    return true;
  }

  private toBody(draft: ServiceDraft) {
    const durationMinutes = Number(draft.durationMinutes);
    const priceCents = pesosToCents(draft.pricePesos);
    const depositCents = pesosToCents(draft.depositPesos);
    if (!Number.isInteger(durationMinutes) || durationMinutes <= 0 || priceCents === null || depositCents === null) {
      draft.message = 'Revisa duración, precio y anticipo. Usa pesos, por ejemplo 850.';
      this.drafts.set([...this.drafts()]);
      return null;
    }
    return {
      name: draft.name.trim(),
      description: draft.description.trim(),
      durationMinutes,
      priceCents,
      depositCents,
      active: draft.active,
    };
  }

  private loadPayments(): void {
    forkJoin({
      account: this.api.payoutAccount(),
      transactions: this.api.paymentTransactions(),
    }).subscribe({
      next: ({ account, transactions }) => {
        this.payoutBank.set(account.bankName);
        this.payoutHolder.set(account.holderName);
        this.payoutClabe.set(account.clabe);
        this.transactions.set(transactions);
      },
      error: (error: HttpErrorResponse) => {
        if (this.expired(error)) {
          return;
        }
        this.payoutMessage.set(this.readError(error, 'No pudimos leer la cuenta de cobro.'));
      },
    });
  }

  private visibleSections(): Section[] {
    return this.administrator() ? sectionOrder : sectionOrder.filter((item) => item !== 'pagos');
  }

  private showSection(value: Section): void {
    if (value === this.section() || !this.visibleSections().includes(value)) {
      return;
    }
    const forward = this.visibleSections().indexOf(value) > this.visibleSections().indexOf(this.section());
    this.section.set(value);
    const side = this.sectionSlide().endsWith('-a') ? 'b' : 'a';
    this.sectionSlide.set(`${forward ? 'forward' : 'back'}-${side}`);
    queueMicrotask(() => {
      document.querySelector('ion-segment-button.segment-button-checked')?.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: 'smooth',
      });
    });
  }

  private stepSection(delta: 1 | -1): void {
    const sections = this.visibleSections();
    const next = sections[sections.indexOf(this.section()) + delta];
    if (next) {
      this.showSection(next);
    }
  }

  private resisted(dx: number): number {
    const sections = this.visibleSections();
    const index = sections.indexOf(this.section());
    const blocked = (index <= 0 && dx > 0) || (index >= sections.length - 1 && dx < 0);
    if (blocked) {
      return dx * 0.28;
    }
    return Math.max(-140, Math.min(140, dx));
  }

  private mobileGesture(event: PointerEvent): boolean {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      return true;
    }
    return window.matchMedia('(max-width: 900px)').matches;
  }

  private interactiveTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      target.closest(
        'input, textarea, select, button, a, ion-button, ion-input, ion-textarea, ion-toggle, ion-select, ion-datetime, ion-checkbox, ion-radio',
      ) !== null
    );
  }

  private readError(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return typeof message === 'string' ? message : fallback;
  }
}

function isSection(value: string | number | undefined): value is Section {
  return sectionOrder.some((section) => section === value);
}

function pesosToCents(value: string): number | null {
  const pesos = Number(value);
  if (!Number.isFinite(pesos) || pesos < 0) {
    return null;
  }
  const cents = Math.round(pesos * 100);
  return Number.isInteger(cents) ? cents : null;
}

interface CalendarCell {
  key: string;
  date: string | null;
  number: number | null;
  open: boolean;
  half: string | null;
  past: boolean;
  today: boolean;
  label: string;
}

interface ServiceCalendar {
  id: string;
  label: string;
  weeks: CalendarCell[][];
}

function normalizeSpecial(day: SpecialDay): SpecialDay {
  return {
    day: day.day.slice(0, 10),
    kind: day.kind,
    opensAt: day.opensAt ? day.opensAt.slice(0, 5) : null,
    closesAt: day.closesAt ? day.closesAt.slice(0, 5) : null,
  };
}

function sameSpecial(left: SpecialDay, right: SpecialDay): boolean {
  return left.day === right.day && left.kind === right.kind && left.opensAt === right.opensAt && left.closesAt === right.closesAt;
}

function withOpen(days: SpecialDay[], day: string): SpecialDay[] {
  return [...days.filter((item) => item.day.slice(0, 10) !== day), { day, kind: 'open', opensAt: null, closesAt: null }];
}

function withHoliday(days: SpecialDay[], day: string): SpecialDay[] {
  return [...days.filter((item) => item.day.slice(0, 10) !== day), { day, kind: 'holiday', opensAt: null, closesAt: null }];
}

function draftOf(journal: WorkingHours, patch: Partial<WorkingHoursDraft> = {}): WorkingHoursDraft {
  return {
    opensAt: journal.opensAt,
    closesAt: journal.closesAt,
    sunday: journal.sunday,
    monday: journal.monday,
    tuesday: journal.tuesday,
    wednesday: journal.wednesday,
    thursday: journal.thursday,
    friday: journal.friday,
    saturday: journal.saturday,
    allowWeekends: journal.allowWeekends,
    allowHolidays: journal.allowHolidays,
    allowHalfDays: journal.allowHalfDays,
    ...patch,
  };
}

function spaToday(): string {
  return new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
}

function addMonths(year: number, month: number, amount: number): { year: number; month: number } {
  const index = year * 12 + month + amount;
  const nextYear = Math.floor(index / 12);
  return { year: nextYear, month: index - nextYear * 12 };
}

function weekdayIndex(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

function weekdayIsOpen(journal: WorkingHours, weekday: number): boolean {
  if ((weekday === 0 || weekday === 6) && !journal.allowWeekends) {
    return false;
  }
  return journal[weekdayKeys[weekday]];
}

function specialOn(journal: WorkingHours, day: string): SpecialDay | undefined {
  return journal.days.find((item) => item.day.slice(0, 10) === day);
}

function describeDay(journal: WorkingHours, day: string): { open: boolean; half: string | null } {
  const special = specialOn(journal, day);
  if (special?.kind === 'half_day') {
    const open =
      journal.allowHalfDays &&
      weekdayIsOpen(journal, weekdayIndex(day)) &&
      special.opensAt !== null &&
      special.closesAt !== null;
    return {
      open,
      half: open && special.opensAt && special.closesAt ? `${shortTime(special.opensAt)}–${shortTime(special.closesAt)}` : null,
    };
  }
  if (special?.kind === 'open') {
    return { open: true, half: null };
  }
  if (special?.kind === 'holiday' && !journal.allowHolidays) {
    return { open: false, half: null };
  }
  return { open: weekdayIsOpen(journal, weekdayIndex(day)), half: null };
}

function shortTime(value: string): string {
  const [hour, minute] = value.slice(0, 5).split(':');
  return minute === '00' ? String(Number(hour)) : `${Number(hour)}:${minute}`;
}

function buildMonth(journal: WorkingHours, cursor: { year: number; month: number }): ServiceCalendar {
  const { year, month } = cursor;
  const mondayIndex = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const today = spaToday();
  const cells: CalendarCell[] = [];
  for (let index = 0; index < mondayIndex; index += 1) {
    cells.push(emptyCell(`pad-${year}-${month}-${index}`));
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const status = describeDay(journal, date);
    const service = status.half ? `hay servicio de ${status.half}` : status.open ? 'hay servicio' : 'sin servicio';
    cells.push({
      key: date,
      date,
      number: day,
      open: status.open,
      half: status.half,
      past: date < today,
      today: date === today,
      label: `${day} de ${monthNames[month]}, ${service}`,
    });
  }
  let tail = 0;
  while (cells.length % 7 !== 0) {
    tail += 1;
    cells.push(emptyCell(`tail-${year}-${month}-${tail}`));
  }
  const weeks: CalendarCell[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return { id: `${year}-${month}`, label: `${monthNames[month]} ${year}`, weeks };
}

function emptyCell(key: string): CalendarCell {
  return { key, date: null, number: null, open: false, half: null, past: true, today: false, label: '' };
}
