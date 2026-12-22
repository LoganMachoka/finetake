// comments.component.ts
import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { CommentItem } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import {
  AvatarComponent,
  EmptyComponent,
  TimeAgoPipe,
  VerifiedComponent,
} from '../../shared/ui';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';

export interface CommentDeletePayload {
  id: string;
  text: string;
}

@Component({
  selector: 'ft-comments',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    IconComponent,
    AvatarComponent,
    VerifiedComponent,
    TimeAgoPipe,
    EmptyComponent,
  ],
  templateUrl: './comments.component.html',
})
export class CommentsComponent implements OnInit {
  postId = input.required<string>();
  closed = output<void>();
  countChanged = output<number>();

  // NEW: Ask the parent to show a confirmation modal.
  deleteRequested = output<CommentDeletePayload>();

  private api = inject(Api);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(Toast);

  items = signal<CommentItem[]>([]);
  cursor = signal<string | null>(null);
  loading = signal(false);
  busy = signal(false);
  busyId = signal<string | null>(null);
  editingId = signal<string | null>(null);
  total = signal(0);

  text = '';
  editText = '';

  ngOnInit() {
    this.load();
  }

  isOwner(comment: CommentItem): boolean {
    const user = this.auth.user();
    return !!user && user.id === comment.author.id;
  }

  isAdmin(): boolean {
    return this.auth.user()?.role === 'SUPER_ADMIN';
  }

  canManage(comment: CommentItem): boolean {
    return this.isOwner(comment) || this.isAdmin();
  }

  load() {
    if (this.loading() || !this.cursor() && this.items().length > 0) {
      return;
    }

    this.loading.set(true);

    this.api.comments(this.postId(), this.cursor()).subscribe({
      next: (page) => {
        const existingIds = new Set(this.items().map((item) => item.id));
        const newItems = page.items.filter((item) => !existingIds.has(item.id));

        this.items.update((list) => [...list, ...newItems]);
        this.cursor.set(page.nextCursor);
        this.total.update((n) => n + newItems.length);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.toast.error(error);
      },
    });
  }

  send() {
    if (!this.auth.isAuthed()) {
      this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      this.closed.emit();
      return;
    }

    const body = this.text.trim();
    if (!body || this.busy()) return;

    this.busy.set(true);

    this.api.addComment(this.postId(), body).subscribe({
      next: (comment) => {
        const user = this.auth.user();

        if (user) {
          this.items.update((list) => [
            {
              id: comment.id,
              body: comment.body,
              createdAt: comment.createdAt,
              author: {
                id: user.id,
                handle: user.handle,
                displayName: user.displayName,
                verified: user.verified,
                avatarUrl: null,
              },
            },
            ...list,
          ]);

          this.total.update((count) => count + 1);
          this.countChanged.emit(1);
        }

        this.text = '';
        this.busy.set(false);
      },
      error: (error) => {
        this.busy.set(false);
        this.toast.error(error);
      },
    });
  }

  startEdit(comment: CommentItem) {
    if (!this.canManage(comment) || !this.isOwner(comment)) return;

    this.editingId.set(comment.id);
    this.editText = comment.body;
  }

  cancelEdit() {
    this.editingId.set(null);
    this.editText = '';
  }

  saveEdit(comment: CommentItem) {
    if (!this.canManage(comment) || this.busyId()) return;

    const body = this.editText.trim();

    if (!body) {
      this.toast.error('Comment cannot be empty.');
      return;
    }

    if (body.length > 1000) {
      this.toast.error('Comment cannot exceed 1000 characters.');
      return;
    }

    if (body === comment.body) {
      this.cancelEdit();
      return;
    }

    this.busyId.set(comment.id);

    this.api.editComment(this.postId(), comment.id, body).subscribe({
      next: (updated) => {
        this.items.update((list) =>
          list.map((item) =>
            item.id === comment.id
              ? { ...item, body: updated.body }
              : item,
          ),
        );

        this.busyId.set(null);
        this.cancelEdit();
        this.toast.show('Comment updated.');
      },
      error: (error) => {
        this.busyId.set(null);
        this.toast.error(error);
      },
    });
  }

  // CHANGED: No more confirm(). Just emit the request upward.
  deleteComment(comment: CommentItem) {
    if (!this.canManage(comment) || this.busyId()) return;

    this.deleteRequested.emit({ id: comment.id, text: comment.body });
  }

  // NEW: Called by the parent after the API delete succeeds.
  removeLocal(commentId: string) {
    this.items.update((list) => list.filter((item) => item.id !== commentId));
    this.total.update((count) => Math.max(0, count - 1));

    if (this.editingId() === commentId) {
      this.cancelEdit();
    }
  }
}