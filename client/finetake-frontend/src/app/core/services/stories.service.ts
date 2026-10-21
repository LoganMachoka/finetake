import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, filter, map, tap } from 'rxjs/operators';
import {
  CreateStoryDto,
  DeleteStoryResult,
  RecordViewResult,
  Story,
  StoryFeedGroup,
  StoryView,
} from '../models/story.model';
import { environment } from '../../../environments/environment';


const MAX_CAPTION_LENGTH = 500;
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ['image/', 'video/'];

@Injectable({ providedIn: 'root' })
export class StoriesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl.replace(/\/+$/, '')}/stories`;

  // Simple in-memory cache for the feed (optional signal state).
  readonly feed = signal<StoryFeedGroup[]>([]);
  readonly myStories = signal<Story[]>([]);
  readonly loading = signal(false);

  /** Create a story. */
  createStory(dto: CreateStoryDto): Observable<Story> {
    this.validateCreate(dto);

    const formData = new FormData();
    formData.append('file', dto.file, dto.file.name);

    if (dto.caption?.trim()) {
      formData.append('caption', dto.caption.trim());
    }

    return this.http
      .post<Story>(this.baseUrl, formData, {
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        filter((event) => event.type === HttpEventType.Response),
        map((event) => (event as any).body as Story),
        catchError(this.handleError)
      );
  }

  /** Create with upload progress callback. */
  createStoryWithProgress(
    dto: CreateStoryDto,
    onProgress?: (percent: number) => void
  ): Observable<Story> {
    this.validateCreate(dto);

    const formData = new FormData();
    formData.append('file', dto.file, dto.file.name);

    if (dto.caption?.trim()) {
      formData.append('caption', dto.caption.trim());
    }

    return this.http
      .post<Story>(this.baseUrl, formData, {
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        tap((event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            onProgress?.(Math.round((event.loaded / event.total) * 100));
          }
        }),
        filter((event) => event.type === HttpEventType.Response),
        map((event) => (event as any).body as Story),
        catchError(this.handleError)
      );
  }

  /** Get grouped feed. */
  getFeed(): Observable<StoryFeedGroup[]> {
    this.loading.set(true);
    return this.http.get<StoryFeedGroup[]>(`${this.baseUrl}/feed`).pipe(
      tap((groups) => {
        this.feed.set(groups);
        this.loading.set(false);
      }),
      catchError((err) => {
        this.loading.set(false);
        return this.handleError(err);
      })
    );
  }

  /** Get the authenticated user's stories. */
  getMyStories(): Observable<Story[]> {
    return this.http.get<Story[]>(`${this.baseUrl}/mine`).pipe(
      tap((stories) => this.myStories.set(stories)),
      catchError(this.handleError)
    );
  }

  /** Get a single story. */
  getStory(id: string): Observable<Story> {
    return this.http
      .get<Story>(`${this.baseUrl}/${id}`)
      .pipe(catchError(this.handleError));
  }

  /** Record a view (idempotent). */
  recordView(id: string): Observable<RecordViewResult> {
    return this.http
      .post<RecordViewResult>(`${this.baseUrl}/${id}/view`, {})
      .pipe(catchError(this.handleError));
  }

  /** Get the viewer list (owner only). */
  getViews(id: string): Observable<StoryView[]> {
    return this.http
      .get<StoryView[]>(`${this.baseUrl}/${id}/views`)
      .pipe(catchError(this.handleError));
  }

  /** Soft-delete a story. */
  deleteStory(id: string): Observable<DeleteStoryResult> {
    return this.http
      .delete<DeleteStoryResult>(`${this.baseUrl}/${id}`)
      .pipe(
        tap(() => {
          this.feed.update((groups) =>
            groups
              .map((g) => ({
                ...g,
                stories: g.stories.filter((s) => s.id !== id),
              }))
              .filter((g) => g.stories.length > 0)
          );
          this.myStories.update((list) => list.filter((s) => s.id !== id));
        }),
        catchError(this.handleError)
      );
  }

  // ---- Helpers -------------------------------------------------------------

  private validateCreate(dto: CreateStoryDto): void {
    if (!dto.file) {
      throw new Error('A story image or video is required.');
    }
    if (dto.file.size > MAX_FILE_SIZE) {
      throw new Error('File exceeds the 50MB limit.');
    }
    const okMime = ALLOWED_MIME_PREFIXES.some((p) =>
      dto.file.type.startsWith(p)
    );
    if (!okMime) {
      throw new Error('Only image or video files are allowed.');
    }
    if (dto.caption && dto.caption.length > MAX_CAPTION_LENGTH) {
      throw new Error(`Caption cannot exceed ${MAX_CAPTION_LENGTH} characters.`);
    }
  }

  private handleError = (error: any): Observable<never> => {
    const message =
      error?.error?.message ||
      error?.message ||
      'An unexpected error occurred.';
    return throwError(() => new Error(message));
  };
}