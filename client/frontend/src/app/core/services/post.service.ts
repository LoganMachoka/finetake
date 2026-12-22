
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Page,
  Post,
  CommentItem,
  Creator,
  GalleryRow,
  GalleryDetail,
  GalleryCustomer,
  GalleryVisibility,
  MyPhoto,
  PaymentView,
} from '../models/models';
import { environment } from '../../../environments/environment';

const B = environment.apiBaseUrl.replace(/\/+$/, '');

const qs = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o).reduce(
    (p, [k, v]) =>
      v === undefined || v === null || v === ''
        ? p
        : p.set(k, String(v)),
    new HttpParams(),
  );

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  // ---- Posts / feed ----

  feed(section: string, cursor?: string | null, author?: string) {
    return this.http.get<Page<Post>>(`${B}/posts`, {
      params: qs({ section, cursor, author, limit: 12 }),
    });
  }

  saved(cursor?: string | null) {
    return this.http.get<Page<Post>>(`${B}/me/saved`, {
      params: qs({ cursor }),
    });
  }

  getPost(id: string) {
    return this.http.get<Post>(`${B}/posts/${id}`);
  }

  createPost(fd: FormData) {
    return this.http.post<Post>(`${B}/posts`, fd);
  }

  updatePost(id: string, fd: FormData) {
    return this.http.patch<Post>(`${B}/posts/${id}`, fd);
  }

  deletePost(id: string) {
    return this.http.delete<void>(`${B}/posts/${id}`);
  }

  like(id: string, on: boolean) {
    return on
      ? this.http.post(`${B}/posts/${id}/like`, {})
      : this.http.delete(`${B}/posts/${id}/like`);
  }

  save(id: string, on: boolean) {
    return on
      ? this.http.post(`${B}/posts/${id}/save`, {})
      : this.http.delete(`${B}/posts/${id}/save`);
  }

  // ---- Comments ----

  comments(id: string, cursor?: string | null) {
    return this.http.get<Page<CommentItem>>(`${B}/posts/${id}/comments`, {
      params: qs({ cursor }),
    });
  }

  addComment(id: string, body: string) {
    return this.http.post<{ id: string; body: string; createdAt: string }>(
      `${B}/posts/${id}/comments`,
      { body },
    );
  }

  editComment(postId: string, commentId: string, body: string) {
    return this.http.patch<CommentItem>(
      `${B}/posts/${postId}/comments/${commentId}`,
      { body },
    );
  }

  deleteComment(postId: string, commentId: string) {
    return this.http.delete<void>(
      `${B}/posts/${postId}/comments/${commentId}`,
    );
  }

  // ---- Creators ----

  creators(q?: string, role?: string, cursor?: string | null) {
    return this.http.get<Page<Creator>>(`${B}/users`, {
      params: qs({ q, role, cursor, limit: 18 }),
    });
  }

  creator(handle: string) {
    return this.http.get<Creator>(`${B}/users/${handle}`);
  }

  follow(handle: string, on: boolean) {
    return on
      ? this.http.post(`${B}/users/${handle}/follow`, {})
      : this.http.delete(`${B}/users/${handle}/follow`);
  }

  creatorGalleries(handle: string) {
    return this.http.get<Page<GalleryRow>>(
      `${B}/users/${handle}/galleries`,
    );
  }

  // ---- Galleries ----

  gallery(id: string) {
    return this.http.get<GalleryDetail>(`${B}/galleries/${id}`);
  }

  myGalleries() {
    return this.http.get<Page<GalleryRow>>(`${B}/me/galleries`);
  }

  /**
   * Search active customer accounts.
   * Backend: GET /galleries/customers?q=...
   */
  searchGalleryCustomers(q: string, cursor?: string | null) {
    return this.http.get<Page<GalleryCustomer>>(
      `${B}/galleries/customers`,
      {
        params: qs({ q, cursor, limit: 15 }),
      },
    );
  }

  /**
   * Galleries privately shared with the authenticated customer.
   * Backend: GET /me/shared-galleries
   */
  sharedGalleries(cursor?: string | null) {
    return this.http.get<Page<GalleryRow>>(
      `${B}/me/shared-galleries`,
      {
        params: qs({ cursor, limit: 12 }),
      },
    );
  }

  createGallery(b: {
    title: string;
    description?: string;
    location?: string;
    priceKes?: number;
    visibility?: GalleryVisibility;
    accessUserIds?: string[];
  }) {
    return this.http.post<GalleryRow>(`${B}/galleries`, b);
  }

  updateGallery(
    id: string,
    b: {
      title?: string;
      description?: string;
      location?: string;
      priceKes?: number;
      visibility?: GalleryVisibility;
      accessUserIds?: string[];
      isPublished?: boolean;
    },
  ) {
    return this.http.patch<GalleryRow>(`${B}/galleries/${id}`, b);
  }

  setPublished(id: string, isPublished: boolean) {
    return this.updateGallery(id, { isPublished });
  }

  uploadPhotos(id: string, fd: FormData) {
    return this.http.post<{ uploaded: number }>(
      `${B}/galleries/${id}/photos`,
      fd,
    );
  }

  // ---- Photos ----

  myPhotos(cursor?: string | null) {
    return this.http.get<Page<MyPhoto>>(`${B}/me/photos`, {
      params: qs({ cursor }),
    });
  }

  originalBlob(photoId: string) {
    return this.http.get(`${B}/photos/${photoId}/download`, {
      responseType: 'blob',
    });
  }

  // ---- Payments ----

  pay(photoId: string, phone: string, idempotencyKey: string) {
    return this.http.post<PaymentView>(`${B}/payments/photo`, {
      photoId,
      phone,
      idempotencyKey,
    });
  }

  payment(id: string) {
    return this.http.get<PaymentView>(`${B}/payments/${id}`);
  }
}
