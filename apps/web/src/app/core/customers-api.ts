import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export interface GuestProfile {
  id: string;
  givenName: string;
  familyName: string;
  phone: string;
  email: string;
}

@Injectable({ providedIn: 'root' })
export class CustomersApi {
  private readonly http = inject(HttpClient);

  register(body: { givenName: string; familyName: string; phone: string; email: string }): Observable<GuestProfile> {
    return this.http.post<GuestProfile>(`${environment.apiUrl}/customers`, body);
  }
}
