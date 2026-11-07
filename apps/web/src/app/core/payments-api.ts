import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export interface PaymentInstructions {
  available: boolean;
  bankName: string;
  holderName: string;
  clabe: string;
}

export interface CheckoutConfig {
  card: boolean;
}

export interface CardCheckout {
  clientSecret: string;
  publishableKey: string;
  sessionId: string;
  transactionId: string;
}

export interface CheckoutConfirmation {
  paid: boolean;
  notices: { email: 'sent' | 'failed' | 'skipped'; whatsapp: 'sent' | 'failed' | 'skipped' } | null;
}

@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly http = inject(HttpClient);

  instructions(): Observable<PaymentInstructions> {
    return this.http.get<PaymentInstructions>(`${environment.apiUrl}/payments/instructions`);
  }

  checkoutConfig(): Observable<CheckoutConfig> {
    return this.http.get<CheckoutConfig>(`${environment.apiUrl}/payments/checkout-config`);
  }

  checkout(body: { reservationId: string; guestId: string }): Observable<CardCheckout> {
    return this.http.post<CardCheckout>(`${environment.apiUrl}/payments/checkout`, body);
  }

  confirmCheckout(body: { reservationId: string; sessionId: string }): Observable<CheckoutConfirmation> {
    return this.http.post<CheckoutConfirmation>(`${environment.apiUrl}/payments/checkout/confirm`, body);
  }
}
