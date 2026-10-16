// post-card.component.ts
import { Component, inject, input, signal } from '@angular/core';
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
import { Api } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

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
  ],
  templateUrl: './post-card.component.html',
})
export class PostCardComponent {
  post = input.required<Post>();

  idx = signal(0);
  comments = signal(false);

  private api = inject(Api);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(Toast);

  /** Apply optimistic changes to the existing post object. */
  private patch(p: Partial<Post>) {
    Object.assign(this.post(), p);
  }

  private guard() {
    if (this.auth.isAuthed()) {
      return true;
    }

    this.router.navigate(['/login'], {
      queryParams: { returnUrl: this.router.url },
    });

    return false;
  }

  toggleLike() {
    if (!this.guard()) return;

    const p = this.post();
    const previousLiked = p.likedByMe;
    const previousCount = p.likeCount;
    const on = !previousLiked;

    this.patch({
      likedByMe: on,
      likeCount: Math.max(0, previousCount + (on ? 1 : -1)),
    });

    this.api.like(p.id, on).subscribe({
      error: (error) => {
        this.patch({
          likedByMe: previousLiked,
          likeCount: previousCount,
        });

        this.toast.error(error);
      },
    });
  }

  toggleSave() {
    if (!this.guard()) return;

    const p = this.post();
    const previousSaved = p.savedByMe;
    const on = !previousSaved;

    this.patch({ savedByMe: on });

    this.api.save(p.id, on).subscribe({
      next: () => {
        this.toast.show(on ? 'Saved' : 'Removed from saved');
      },
      error: (error) => {
        this.patch({ savedByMe: previousSaved });
        this.toast.error(error);
      },
    });
  }

  /**
   * Receives +1 when a comment is added and -1 when one is deleted.
   */
  onCommentCountChanged(change: number) {
    const currentCount = this.post().commentCount;

    this.patch({
      commentCount: Math.max(0, currentCount + change),
    });
  }

  onScroll(event: Event) {
    const element = event.target as HTMLElement;

    if (element.clientWidth > 0) {
      this.idx.set(
        Math.round(element.scrollLeft / element.clientWidth),
      );
    }
  }
}