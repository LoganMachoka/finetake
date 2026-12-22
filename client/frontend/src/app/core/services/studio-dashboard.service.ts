import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';


import {
  StudioDashboardPage,
  StudioGallery,
  StudioOverview,
  StudioPost,
} from '../models/studio-dashboard.models';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class StudioDashboardService {
  private readonly http = inject(HttpClient);

  private readonly api = `${environment.apiBaseUrl.replace(/\/+$/, '')}/studio/dashboard`;

  getOverview(): Observable<StudioOverview> {
    return this.http.get<StudioOverview>(`${this.api}/overview`);
  }

  getPosts(
    limit = 20,
    cursor?: string | null,
  ): Observable<StudioDashboardPage<StudioPost>> {
    return this.http.get<StudioDashboardPage<StudioPost>>(
      `${this.api}/posts`,
      { params: this.buildParams(limit, cursor) },
    );
  }

  getGalleries(
    limit = 20,
    cursor?: string | null,
  ): Observable<StudioDashboardPage<StudioGallery>> {
    return this.http.get<StudioDashboardPage<StudioGallery>>(
      `${this.api}/galleries`,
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