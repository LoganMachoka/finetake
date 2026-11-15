
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PhotographerOverview, PhotographerGallery, PhotographerPost, PhotographerTransaction, DashboardPage } from '../../../../core/models/photographer-dashboard.models';
import { PhotographerDashboardService } from '../../../../core/services/photographer-dashboard.service';
import { CreatorPayoutService } from '../../../../core/services/creator-payout.service';
import { PhotographerPayout, PhotographerPayoutBalance } from '../../../../core/models/editor-dashboard.models';


@Component({
  selector: 'ft-photographer-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './photographer-dashboard.component.html',
  styleUrl: './photographer-dashboard.component.css',
})
export class PhotographerDashboardComponent implements OnInit {
  private readonly dashboard = inject(PhotographerDashboardService);
  private readonly payouts = inject(CreatorPayoutService);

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

  payoutBalance: PhotographerPayoutBalance | null = null;

  loadingPayoutBalance = true;
  payoutBalanceError = '';

// Payout request state
  payoutPhone = '';
  requestingPayout = false;
  payoutConfirmationOpen = false;
  payoutRequestError = '';
  payoutRequestSuccess = '';

  // Payout history
  payoutHistory: PhotographerPayout[] = [];
  loadingPayoutHistory = true;
  loadingMorePayouts = false;
  payoutHistoryError = '';
  payoutHistoryCursor: string | null = null;
  payoutHistoryHasMore = false;

  private payoutIdempotencyKey: string | null = null;


  ngOnInit(): void {
    this.loadOverview();
    this.loadGalleries();
    this.loadPosts();
    this.loadTransactions();
    this.loadPayoutBalance();
    this.loadPayoutHistory();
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

  loadPayoutBalance(): void {
    this.loadingPayoutBalance = true;
    this.payoutBalanceError = '';
  
    this.payouts.getBalance()
      .pipe(finalize(() => (this.loadingPayoutBalance = false)))
      .subscribe({
        next: (result) => {
          this.payoutBalance = result;
        },
        error: () => {
          this.payoutBalanceError =
            'Could not load your earnings information.';
        },
      });
  }

  openPayoutConfirmation(): void {
    this.payoutRequestError = '';
    this.payoutRequestSuccess = '';
  
    const phone = this.payoutPhone.trim();
  
    if (phone.length < 9 || phone.length > 15) {
      this.payoutRequestError =
        'Enter a valid M-Pesa phone number (9–15 characters).';
      return;
    }
  
    if (!this.payoutBalance || this.payoutBalance.availableKes <= 0) {
      this.payoutRequestError = 'You have no available balance to withdraw.';
      return;
    }
  
    // Generate once and retain for retries of the same request.
    this.payoutIdempotencyKey ??= crypto.randomUUID();
  
    this.payoutConfirmationOpen = true;
  }
  
  cancelPayoutConfirmation(): void {
    this.payoutConfirmationOpen = false;
    this.payoutIdempotencyKey = null;
  }
  
  submitPayoutRequest(): void {
    if (this.requestingPayout || !this.payoutIdempotencyKey) {
      return;
    }
  
    this.requestingPayout = true;
    this.payoutRequestError = '';
    this.payoutRequestSuccess = '';
  
    this.payouts
      .requestPayout(this.payoutPhone.trim(), this.payoutIdempotencyKey)
      .pipe(finalize(() => (this.requestingPayout = false)))
      .subscribe({
        next: (payout) => {
          this.payoutConfirmationOpen = false;
          this.payoutRequestSuccess =
            `Your payout request of KES ${payout.amountKes.toLocaleString()} ` +
            `has been submitted successfully.`;
  
          this.payoutPhone = '';
          this.payoutIdempotencyKey = null;
  
          this.loadPayoutBalance();
        },
        error: (error) => {
          this.payoutRequestError =
            error?.error?.message ||
            'Unable to submit your payout request. Please try again.';
        },
      });
  }

  onPayoutPhoneChange(value: string): void {
    this.payoutPhone = value;
    this.payoutIdempotencyKey = null;
    this.payoutConfirmationOpen = false;
    this.payoutRequestError = '';
  }

  loadPayoutHistory(): void {
    this.loadingPayoutHistory = true;
    this.payoutHistoryError = '';
    this.payoutHistoryCursor = null;
    this.payoutHistory = [];
  
    this.payouts.getHistory()
      .pipe(finalize(() => (this.loadingPayoutHistory = false)))
      .subscribe({
        next: (result) => {
          this.payoutHistory = result.items;
          this.payoutHistoryCursor = result.nextCursor;
          this.payoutHistoryHasMore = result.hasMore;
        },
        error: () => {
          this.payoutHistoryError =
            'Could not load your payout history.';
        },
      });
  }
  
  loadMorePayouts(): void {
    if (
      this.loadingMorePayouts ||
      !this.payoutHistoryHasMore ||
      !this.payoutHistoryCursor
    ) {
      return;
    }
  
    this.loadingMorePayouts = true;
  
    this.payouts.getHistory(this.payoutHistoryCursor)
      .pipe(finalize(() => (this.loadingMorePayouts = false)))
      .subscribe({
        next: (result) => {
          this.payoutHistory = [
            ...this.payoutHistory,
            ...result.items,
          ];
  
          this.payoutHistoryCursor = result.nextCursor;
          this.payoutHistoryHasMore = result.hasMore;
        },
        error: () => {
          this.payoutHistoryError =
            'Could not load more payout records. Please try again.';
        },
      });
  }
  
  getPayoutStatusClass(status: string): string {
    const classes: Record<string, string> = {
      PENDING: 'bg-amber-100 text-amber-800',
      PROCESSING: 'bg-blue-100 text-blue-800',
      SUCCESS: 'bg-green-100 text-green-800',
      FAILED: 'bg-red-100 text-red-800',
      REVERSED: 'bg-purple-100 text-purple-800',
    };
  
    return classes[status] ?? 'bg-gray-100 text-gray-700';
  }
  
  getPayoutStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      PENDING: 'Pending',
      PROCESSING: 'Processing',
      SUCCESS: 'Successful',
      FAILED: 'Failed',
      REVERSED: 'Reversed',
    };
  
    return labels[status] ?? status;
  }

  trackById(
    _index: number,
    item: { id: string },
  ): string {
    return item.id;
  }
}
