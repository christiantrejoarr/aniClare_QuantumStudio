import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { CustomersApi } from '../core/customers-api';
import { rememberGuest } from '../core/guest-id';

@Component({
  selector: 'app-guest-form',
  templateUrl: 'guest-form.html',
  styleUrl: 'guest-form.scss',
})
export class GuestForm {
  private readonly customers = inject(CustomersApi);
  readonly registered = output<void>();
  readonly dismissed = output<void>();
  readonly givenName = signal('');
  readonly familyName = signal('');
  readonly phone = signal('');
  readonly email = signal('');
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  ready(): boolean {
    return this.givenName().trim().length >= 2 && this.familyName().trim().length >= 2 && this.phone().length === 10 && this.email().includes('@');
  }

  onField(field: 'givenName' | 'familyName' | 'email', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (field === 'givenName') {
      this.givenName.set(value);
    } else if (field === 'familyName') {
      this.familyName.set(value);
    } else {
      this.email.set(value);
    }
  }

  onPhone(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 10));
  }

  async submit(): Promise<void> {
    if (!this.ready() || this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    try {
      const guest = await firstValueFrom(
        this.customers.register({
          givenName: this.givenName().trim(),
          familyName: this.familyName().trim(),
          phone: this.phone(),
          email: this.email().trim(),
        }),
      );
      rememberGuest({
        id: guest.id,
        givenName: guest.givenName,
        familyName: guest.familyName,
        phone: guest.phone,
        email: guest.email,
      });
      this.registered.emit();
    } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.errorMessage.set(typeof message === 'string' ? message : 'No pudimos registrar a la persona.');
    } finally {
      this.submitting.set(false);
    }
  }
}
