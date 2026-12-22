
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  EditorDashboardPage,
  EditorOverview,
  EditorPost,
} from '../models/editor-dashboard.models';
import { environment } from '../../../environments/environment';

const API = `${environment.apiBaseUrl.replace(/\/+$/, '')}/editor/dashboard`;

@Injectable({ providedIn: 'root' })
export class EditorDashboardService {
  private readonly http = inject(HttpClient);

  getOverview() {
    return this.http.get<EditorOverview>(`${API}/overview`);
  }

  getPosts(limit = 20, cursor?: string | null) {
    let params = new HttpParams().set(
      'limit',
      Math.min(Math.max(limit, 1), 50),
    );

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return this.http.get<EditorDashboardPage<EditorPost>>(
      `${API}/posts`,
      { params },
    );
  }
}
