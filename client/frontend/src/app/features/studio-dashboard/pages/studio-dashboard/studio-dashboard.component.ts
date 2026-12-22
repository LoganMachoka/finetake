import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { StudioOverview, StudioPost, StudioGallery, StudioDashboardPage } from '../../../../core/models/studio-dashboard.models';
import { StudioDashboardService } from '../../../../core/services/studio-dashboard.service';



@Component({
  selector: 'app-studio-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe, RouterLink],
  templateUrl: './studio-dashboard.component.html',
  styleUrl: './studio-dashboard.component.css',
})
export class StudioDashboardComponent implements OnInit {
  private readonly dashboardService = inject(StudioDashboardService);

  overview: StudioOverview | null = null;

  posts: StudioPost[] = [];
  galleries: StudioGallery[] = [];

  postsCursor: string | null = null;
  galleriesCursor: string | null = null;

  postsHasMore = false;
  galleriesHasMore = false;

  loading = true;
  loadingPosts = false;
  loadingGalleries = false;

  postsError = '';
  galleriesError = '';
  overviewError = '';

  ngOnInit(): void {
    this.loadOverview();
    this.loadPosts();
    this.loadGalleries();
  }

  loadOverview(): void {
    this.loading = true;
    this.overviewError = '';

    this.dashboardService
      .getOverview()
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (result) => {
          this.overview = result;
        },
        error: (error) => {
          this.overviewError =
            error?.error?.message || 'Unable to load studio overview.';
        },
      });
  }

  loadPosts(): void {
    if (this.loadingPosts) return;

    this.loadingPosts = true;
    this.postsError = '';

    this.dashboardService
      .getPosts(20, this.postsCursor)
      .pipe(finalize(() => (this.loadingPosts = false)))
      .subscribe({
        next: (result: StudioDashboardPage<StudioPost>) => {
          this.posts = [...this.posts, ...result.data];
          this.postsCursor = result.nextCursor;
          this.postsHasMore = result.hasMore;
        },
        error: (error) => {
          this.postsError =
            error?.error?.message || 'Unable to load studio posts.';
        },
      });
  }

  loadGalleries(): void {
    if (this.loadingGalleries) return;

    this.loadingGalleries = true;
    this.galleriesError = '';

    this.dashboardService
      .getGalleries(20, this.galleriesCursor)
      .pipe(finalize(() => (this.loadingGalleries = false)))
      .subscribe({
        next: (result: StudioDashboardPage<StudioGallery>) => {
          this.galleries = [...this.galleries, ...result.data];
          this.galleriesCursor = result.nextCursor;
          this.galleriesHasMore = result.hasMore;
        },
        error: (error) => {
          this.galleriesError =
            error?.error?.message || 'Unable to load studio galleries.';
        },
      });
  }

  retryPosts(): void {
    this.loadPosts();
  }

  retryGalleries(): void {
    this.loadGalleries();
  }

  retryOverview(): void {
    this.loadOverview();
  }

  trackPost(_index: number, post: StudioPost): string {
    return post.id;
  }

  trackGallery(_index: number, gallery: StudioGallery): string {
    return gallery.id;
  }
}