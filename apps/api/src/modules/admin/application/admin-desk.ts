import { BookingFacade, ReservationView } from '../../booking/public';
import { CommunicationSettings, CommunicationsFacade, ReceiptNotices } from '../../communications/public';
import { CatalogFacade, RegisterServiceCommand, ReviseServiceCommand, ServiceView } from '../../catalog/public';
import { AdminUserView, IdentityFacade, SessionProfile } from '../../identity/public';
import { PaymentsFacade, PaymentTransactionView, PayoutAccountView } from '../../payments/public';
import {
  SchedulingFacade,
  SpecialDayCommand,
  TherapistView,
  WorkingHoursCommand,
  WorkingHoursView,
} from '../../scheduling/public';

export class AdminDesk {
  constructor(
    private readonly catalog: CatalogFacade,
    private readonly booking: BookingFacade,
    private readonly identity: IdentityFacade,
    private readonly scheduling: SchedulingFacade,
    private readonly payments: PaymentsFacade,
    private readonly communications: CommunicationsFacade,
  ) {}

  listReservations(): Promise<ReservationView[]> {
    return this.booking.listAgenda();
  }

  attendReservation(reservationId: string): Promise<ReservationView> {
    return this.booking.attend(reservationId);
  }

  cancelReservation(reservationId: string): Promise<ReservationView> {
    return this.booking.cancelFromDesk(reservationId);
  }

  listServices(): Promise<ServiceView[]> {
    return this.catalog.listManaged();
  }

  async reviseService(command: ReviseServiceCommand, actorUsername: string): Promise<ServiceView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede editar servicios.');
    return this.catalog.revise(command);
  }

  registerService(command: RegisterServiceCommand): Promise<ServiceView> {
    return this.catalog.register(command);
  }

  async removeService(serviceId: string, actorUsername: string): Promise<void> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede eliminar servicios.');
    return this.catalog.remove(serviceId);
  }

  profile(actorUsername: string): Promise<SessionProfile> {
    return this.identity.profile(actorUsername);
  }

  listUsers(): Promise<AdminUserView[]> {
    return this.identity.listUsers();
  }

  registerUser(username: string, password: string, administrator: boolean, actorUsername: string): Promise<AdminUserView> {
    return this.identity.registerUser(username, password, administrator, actorUsername);
  }

  reviseUser(id: string, username: string, password: string | undefined, actorUsername: string): Promise<AdminUserView> {
    return this.identity.reviseUser(id, username, password, actorUsername);
  }

  removeUser(id: string, actorUsername: string): Promise<void> {
    return this.identity.removeUser(id, actorUsername);
  }

  listTherapists(): Promise<TherapistView[]> {
    return this.scheduling.list();
  }

  registerTherapist(givenName: string, familyName: string): Promise<TherapistView> {
    return this.scheduling.register(givenName, familyName);
  }

  async reviseTherapist(id: string, givenName: string, familyName: string, actorUsername: string): Promise<TherapistView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede editar terapeutas.');
    return this.scheduling.revise(id, givenName, familyName);
  }

  async removeTherapist(id: string, actorUsername: string): Promise<void> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede eliminar terapeutas.');
    return this.scheduling.remove(id);
  }

  workingHours(): Promise<WorkingHoursView> {
    return this.scheduling.workingHours();
  }

  async saveWorkingHours(command: WorkingHoursCommand, actorUsername: string): Promise<WorkingHoursView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede editar las horas laborales.');
    return this.scheduling.saveWorkingHours(command);
  }

  async addSpecialDay(command: SpecialDayCommand, actorUsername: string): Promise<WorkingHoursView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede editar las horas laborales.');
    return this.scheduling.addSpecialDay(command);
  }

  async removeSpecialDay(day: string, actorUsername: string): Promise<WorkingHoursView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede editar las horas laborales.');
    return this.scheduling.removeSpecialDay(day);
  }

  async payoutAccount(actorUsername: string): Promise<PayoutAccountView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede ver la cuenta de cobro.');
    return this.payments.payoutAccount();
  }

  async savePayoutAccount(
    account: { bankName: string; holderName: string; clabe: string },
    actorUsername: string,
  ): Promise<PayoutAccountView> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede cambiar la cuenta de cobro.');
    return this.payments.savePayoutAccount(account);
  }

  async paymentTransactions(actorUsername: string): Promise<PaymentTransactionView[]> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede ver las transacciones.');
    return this.payments.transactions();
  }

  async communication(actorUsername: string): Promise<CommunicationSettings> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede ver la comunicación.');
    return this.communications.settings();
  }

  async saveCommunication(
    input: { senderEmail?: string; senderPhone?: string },
    actorUsername: string,
  ): Promise<CommunicationSettings> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede cambiar la comunicación.');
    return this.communications.saveSender(input);
  }

  async probeCommunication(actorUsername: string): Promise<ReceiptNotices> {
    await this.identity.assertAdministrator(actorUsername, 'Solo una cuenta administrador puede probar la comunicación.');
    return this.communications.sendProbe();
  }
}
