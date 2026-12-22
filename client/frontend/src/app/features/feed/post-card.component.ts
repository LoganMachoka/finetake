import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Post } from '../../core/models/models';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import {
  AvatarComponent,
  TimeAgoPipe,
  VerifiedComponent,
} from '../../shared/ui';
import { CommentsComponent } from './comments.component';
import { Api } from '../../core/services/post.service';
import { AuthService } from '../../core/services/auth.service';
import { ImagePreviewComponent } from '../../shared/image-preview/image-preview.component';

const CAPTION_LIMIT = 80;

@Component({
  selector: 'ft-post-card',
  standalone: true,
  imports: [
    RouterLink,
    IconComponent,
    AvatarComponent,
    VerifiedComponent,
    TimeAgoPipe,
    CommentsComponent,
    ImagePreviewComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-full',
  },
  templateUrl: './post-card.component.html',
})
export class PostCardComponent {
  post = input.required<Post>();

  // Notify the parent feed when a post is deleted.
  deleted = output<string>();

  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);

  idx = signal(0);
  comments = signal(false);

  // ---- Post management ----

  readonly menuOpen = signal(false);
  readonly deleting = signal(false);
  readonly confirmDelete = signal(false);

  // Hides the card immediately after a successful delete, independent of the
  // parent's list handling.
  readonly removed = signal(false);

  readonly canManage = computed(() => {
    const user = this.auth.user();
    const post = this.post();

    if (!user) return false;

    return user.id === post.author.id || user.role === 'SUPER_ADMIN';
  });

  toggleMenu(): void {
    if (!this.canManage() || this.deleting()) return;

    this.menuOpen.update((open) => !open);
  }

  editPost(): void {
    if (!this.canManage()) return;

    this.menuOpen.set(false);

    this.router.navigate(['/compose', this.post().id]);
  }

  // Opens the confirmation modal.
  deletePost(): void {
    if (!this.canManage() || this.deleting()) return;

    this.menuOpen.set(false);
    this.confirmDelete.set(true);
  }

  cancelDelete(): void {
    if (this.deleting()) return;

    this.confirmDelete.set(false);
  }

  // Performs the actual deletion from the modal's confirm button.
  confirmDeletePost(): void {
    if (!this.canManage() || this.deleting()) return;

    const post = this.post();

    this.deleting.set(true);

    this.api.deletePost(post.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmDelete.set(false);
        this.comments.set(false);
        this.previewSrc.set(null);

        // 1. Remove from the UI instantly.
        this.removed.set(true);

        this.toast.show('Post deleted successfully.');

        // 2. Tell the parent feed to drop it from its data.
        this.deleted.emit(post.id);
      },
      error: (error) => {
        this.deleting.set(false);
        this.toast.error(error, 'Could not delete post.');
      },
    });
  }

  // ---- Comment management ----

  readonly commentToDelete = signal<{ id: string; text: string } | null>(null);
  readonly deletingComment = signal(false);

  requestDeleteComment(comment: { id: string; text: string }): void {
    this.commentToDelete.set(comment);
  }

  cancelDeleteComment(): void {
    if (this.deletingComment()) return;
    this.commentToDelete.set(null);
  }

  confirmDeleteComment(): void {
    const comment = this.commentToDelete();
    const post = this.post();

    if (!comment || this.deletingComment()) return;

    this.deletingComment.set(true);

    // Uses the correct API signature: deleteComment(postId, commentId)
    this.api.deleteComment(post.id, comment.id).subscribe({
      next: () => {
        this.deletingComment.set(false);
        this.commentToDelete.set(null);
        this.toast.show('Comment deleted.');

        // Update the post's comment count
        this.onCommentCountChanged(-1);
      },
      error: (error) => {
        this.deletingComment.set(false);
        this.toast.error(error, 'Could not delete comment.');
      },
    });
  }

  // ---- Read more / less ----

  expanded = signal(false);

  readonly isLong = computed(
    () => (this.post().caption ?? '').length > CAPTION_LIMIT,
  );

  readonly shownCaption = computed(() => {
    const caption = this.post().caption ?? '';

    if (!this.isLong() || this.expanded()) {
      return caption;
    }

    return caption.slice(0, CAPTION_LIMIT).trimEnd() + '…';
  });

  toggleExpand(): void {
    this.expanded.update((value) => !value);
  }

  // ---- Image preview ----

  previewSrc = signal<string | null>(null);

  openPreview(url: string): void {
    this.previewSrc.set(url);
  }

  closePreview(): void {
    this.previewSrc.set(null);
  }

  // ---- Optimistic updates ----

  private patch(p: Partial<Post>): void {
    Object.assign(this.post(), p);
  }

  private guard(): boolean {
    if (this.auth.isAuthed()) {
      return true;
    }

    this.router.navigate(['/login'], {
      queryParams: { returnUrl: this.router.url },
    });

    return false;
  }

  toggleLike(): void {
    if (!this.guard()) return;

    const post = this.post();
    const previousLiked = post.likedByMe;
    const previousCount = post.likeCount;
    const on = !previousLiked;

    this.patch({
      likedByMe: on,
      likeCount: Math.max(0, previousCount + (on ? 1 : -1)),
    });

    this.api.like(post.id, on).subscribe({
      error: (error) => {
        this.patch({
          likedByMe: previousLiked,
          likeCount: previousCount,
        });

        this.toast.error(error);
      },
    });
  }

  toggleSave(): void {
    if (!this.guard()) return;

    const post = this.post();
    const previousSaved = post.savedByMe;
    const on = !previousSaved;

    this.patch({ savedByMe: on });

    this.api.save(post.id, on).subscribe({
      next: () => {
        this.toast.show(on ? 'Saved' : 'Removed from saved');
      },
      error: (error) => {
        this.patch({ savedByMe: previousSaved });
        this.toast.error(error);
      },
    });
  }

  // ---- Comments ----

  onCommentCountChanged(change: number): void {
    const currentCount = this.post().commentCount;

    this.patch({
      commentCount: Math.max(0, currentCount + change),
    });
  }

  // ---- Image carousel ----

  onScroll(event: Event): void {
    const element = event.target as HTMLElement;

    if (element.clientWidth > 0) {
      this.idx.set(Math.round(element.scrollLeft / element.clientWidth));
    }
  }
}