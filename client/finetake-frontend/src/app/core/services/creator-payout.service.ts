import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';
import { PhotographerPayoutBalance, PhotographerPayoutHistory, PhotographerPayout } from '../models/editor-dashboard.models';

const API = `${environment.apiBaseUrl.replace(/\/+$/, '')}/payments`;

@Injectable({ providedIn: 'root' })
export class CreatorPayoutService {
  private readonly http = inject(HttpClient);

  getBalance() {
    return this.http.get<PhotographerPayoutBalance>(
      `${API}/payouts/balance`,
    );
  }

  getHistory(cursor?: string | null) {
    let params = new HttpParams();

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return this.http.get<PhotographerPayoutHistory>(
      `${API}/payouts`,
      { params },
    );
  }

  requestPayout(phone: string, idempotencyKey: string) {
    return this.http.post<PhotographerPayout>(
      `${API}/payouts/request`,
      {
        phone: phone.trim(),
        idempotencyKey,
      },
    );
  }
}