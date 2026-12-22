
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { EditorOverview, EditorPost } from '../../../../core/models/editor-dashboard.models';
import { EditorDashboardService } from '../../../../core/services/editor-dashboard.service';


@Component({
  selector: 'ft-editor-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './editor-dashboard.component.html',
  styleUrl: './editor-dashboard.component.css',
})
export class EditorDashboardComponent implements OnInit {
  private readonly dashboard = inject(EditorDashboardService);

  overview: EditorOverview | null = null;
  posts: EditorPost[] = [];

  loadingOverview = true;
  loadingPosts = true;
  loadingMore = false;

  overviewError = '';
  postsError = '';
  nextCursor: string | null = null;
  hasMore = false;

  ngOnInit(): void {
    this.loadOverview();
    this.loadPosts();
  }

  loadOverview(): void {
    this.loadingOverview = true;
    this.overviewError = '';

    this.dashboard.getOverview()
      .pipe(finalize(() => (this.loadingOverview = false)))
      .subscribe({
        next: (result) => (this.overview = result),
        error: () => {
          this.overviewError = 'Could not load your dashboard overview.';
        },
      });
  }

  loadPosts(): void {
    this.loadingPosts = true;
    this.postsError = '';

    this.dashboard.getPosts(10)
      .pipe(finalize(() => (this.loadingPosts = false)))
      .subscribe({
        next: (result) => {
          this.posts = result.data;
          this.nextCursor = result.nextCursor;
          this.hasMore = result.hasMore;
        },
        error: () => {
          this.postsError = 'Could not load your posts.';
        },
      });
  }

  loadMore(): void {
    if (!this.hasMore || !this.nextCursor || this.loadingMore) {
      return;
    }

    this.loadingMore = true;
    this.postsError = '';

    this.dashboard.getPosts(10, this.nextCursor)
      .pipe(finalize(() => (this.loadingMore = false)))
      .subscribe({
        next: (result) => {
          const existingIds = new Set(this.posts.map((post) => post.id));
          this.posts = [
            ...this.posts,
            ...result.data.filter((post) => !existingIds.has(post.id)),
          ];
          this.nextCursor = result.nextCursor;
          this.hasMore = result.hasMore;
        },
        error: () => {
          this.postsError = 'Could not load more posts. Please retry.';
        },
      });
  }

  trackById(_index: number, post: EditorPost): string {
    return post.id;
  }
}
