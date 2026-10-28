
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PhotographerOverview, PhotographerGallery, PhotographerPost, PhotographerTransaction, DashboardPage } from '../../../../core/models/photographer-dashboard.models';
import { PhotographerDashboardService } from '../../../../core/services/photographer-dashboard.service';


@Component({
  selector: 'ft-photographer-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './photographer-dashboard.component.html',
  styleUrl: './photographer-dashboard.component.css',
})
export class PhotographerDashboardComponent implements OnInit {
  private readonly dashboard = inject(PhotographerDashboardService);

  overview: PhotographerOverview | null = null;
  galleries: PhotographerGallery[] = [];
  posts: PhotographerPost[] = [];
  transactions: PhotographerTransaction[] = [];

  loadingOverview = true;
  loadingGalleries = true;
  loadingPosts = true;
  loadingTransactions = true;

  overviewError = '';
  galleriesError = '';
  postsError = '';
  transactionsError = '';

  ngOnInit(): void {
    this.loadOverview();
    this.loadGalleries();
    this.loadPosts();
    this.loadTransactions();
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

  loadGalleries(): void {
    this.loadingGalleries = true;
    this.galleriesError = '';

    this.dashboard.getGalleries(5)
      .pipe(finalize(() => (this.loadingGalleries = false)))
      .subscribe({
        next: (result: DashboardPage<PhotographerGallery>) => {
          this.galleries = result.data;
        },
        error: () => {
          this.galleriesError = 'Could not load galleries.';
        },
      });
  }

  loadPosts(): void {
    this.loadingPosts = true;
    this.postsError = '';

    this.dashboard.getPosts(5)
      .pipe(finalize(() => (this.loadingPosts = false)))
      .subscribe({
        next: (result: DashboardPage<PhotographerPost>) => {
          this.posts = result.data;
        },
        error: () => {
          this.postsError = 'Could not load posts.';
        },
      });
  }

  loadTransactions(): void {
    this.loadingTransactions = true;
    this.transactionsError = '';

    this.dashboard.getTransactions(5)
      .pipe(finalize(() => (this.loadingTransactions = false)))
      .subscribe({
        next: (result: DashboardPage<PhotographerTransaction>) => {
          this.transactions = result.data;
        },
        error: () => {
          this.transactionsError = 'Could not load transactions.';
        },
      });
  }

  trackById(
    _index: number,
    item: { id: string },
  ): string {
    return item.id;
  }
}
