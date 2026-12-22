import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  AdminAuditLog,
  AdminDashboardPage,
  AdminOverview,
  AdminPayment,
  AdminPost,
  AdminUser,
} from '../models/admin-dashboard.models';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class AdminDashboardService {
  private readonly http = inject(HttpClient);

  private readonly api =
    `${environment.apiBaseUrl.replace(/\/+$/, '')}/admin/dashboard`;

  getOverview(): Observable<AdminOverview> {
    return this.http.get<AdminOverview>(`${this.api}/overview`);
  }

  getUsers(
    limit = 20,
    cursor?: string | null,
  ): Observable<AdminDashboardPage<AdminUser>> {
    return this.http.get<AdminDashboardPage<AdminUser>>(
      `${this.api}/users`,
      { params: this.buildParams(limit, cursor) },
    );
  }

  getPosts(
    limit = 20,
    cursor?: string | null,
  ): Observable<AdminDashboardPage<AdminPost>> {
    return this.http.get<AdminDashboardPage<AdminPost>>(
      `${this.api}/posts`,
      { params: this.buildParams(limit, cursor) },
    );
  }

  getPayments(
    limit = 20,
    cursor?: string | null,
  ): Observable<AdminDashboardPage<AdminPayment>> {
    return this.http.get<AdminDashboardPage<AdminPayment>>(
      `${this.api}/payments`,
      { params: this.buildParams(limit, cursor) },
    );
  }

  getAuditLogs(
    limit = 20,
    cursor?: string | null,
  ): Observable<AdminDashboardPage<AdminAuditLog>> {
    return this.http.get<AdminDashboardPage<AdminAuditLog>>(
      `${this.api}/audit-logs`,
      { params: this.buildParams(limit, cursor) },
    );
  }

  private buildParams(limit: number, cursor?: string | null): HttpParams {
    let params = new HttpParams().set(
      'limit',
      String(Math.min(50, Math.max(1, limit))),
    );

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return params;
  }
}