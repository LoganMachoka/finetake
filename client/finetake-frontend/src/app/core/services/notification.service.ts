// src/app/core/services/notification.service.ts

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NotificationPage, UnreadCountResponse } from '../models/notification.model';
import { environment } from '../../../environments/environment';

const BASE = `${environment.apiBaseUrl.replace(/\/+$/, '')}/notifications`;

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);

  getPage(cursor?: string | null): Promise<NotificationPage> {
    let params = new HttpParams();
    if (cursor) {
      params = params.set('cursor', cursor);
    }
    return firstValueFrom(
      this.http.get<NotificationPage>(BASE, { params }),
    );
  }

  getUnreadCount(): Promise<number> {
    return firstValueFrom(
      this.http.get<UnreadCountResponse>(`${BASE}/unread-count`),
    ).then((r) => r.count);
  }

  markAsSeen(id: string): Promise<void> {
    return firstValueFrom(
      this.http.patch<void>(`${BASE}/${id}/seen`, {}),
    );
  }

  markAllAsSeen(): Promise<void> {
    return firstValueFrom(
      this.http.patch<void>(`${BASE}/seen-all`, {}),
    );
  }
}