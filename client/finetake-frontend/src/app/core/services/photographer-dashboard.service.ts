
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  DashboardPage,
  PhotographerGallery,
  PhotographerOverview,
  PhotographerPhoto,
  PhotographerPost,
  PhotographerTransaction,
} from '../models/photographer-dashboard.models';
import { environment } from '../../../environments/environment';

const API = `${environment.apiBaseUrl.replace(/\/+$/, '')}/photographer/dashboard`;

@Injectable({ providedIn: 'root' })
export class PhotographerDashboardService {
  private readonly http = inject(HttpClient);

  getOverview() {
    return this.http.get<PhotographerOverview>(`${API}/overview`);
  }

  getGalleries(limit = 20, cursor?: string | null) {
    return this.http.get<DashboardPage<PhotographerGallery>>(
      `${API}/galleries`,
      { params: this.paginationParams(limit, cursor) },
    );
  }

  getPhotos(limit = 20, cursor?: string | null) {
    return this.http.get<DashboardPage<PhotographerPhoto>>(
      `${API}/photos`,
      { params: this.paginationParams(limit, cursor) },
    );
  }

  getPosts(limit = 20, cursor?: string | null) {
    return this.http.get<DashboardPage<PhotographerPost>>(
      `${API}/posts`,
      { params: this.paginationParams(limit, cursor) },
    );
  }

  getTransactions(limit = 20, cursor?: string | null) {
    return this.http.get<DashboardPage<PhotographerTransaction>>(
      `${API}/transactions`,
      { params: this.paginationParams(limit, cursor) },
    );
  }

  private paginationParams(limit: number, cursor?: string | null) {
    let params = new HttpParams().set(
      'limit',
      Math.min(Math.max(limit, 1), 50),
    );

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return params;
  }
}
