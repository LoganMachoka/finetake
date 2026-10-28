import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { finalize } from 'rxjs';
import { AdminOverview, AdminUser, AdminPost, AdminPayment, AdminAuditLog, AdminDashboardPage } from '../../../../core/models/admin-dashboard.models';
import { AdminDashboardService } from '../../../../core/services/admin-dashboard.service';



type AdminSection = 'users' | 'posts' | 'payments' | 'audit-logs';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.css',
})
export class AdminDashboardComponent implements OnInit {
  private readonly service = inject(AdminDashboardService);

  overview: AdminOverview | null = null;
  overviewLoading = true;
  overviewError = '';

  users: AdminUser[] = [];
  posts: AdminPost[] = [];
  payments: AdminPayment[] = [];
  auditLogs: AdminAuditLog[] = [];

  usersCursor: string | null = null;
  postsCursor: string | null = null;
  paymentsCursor: string | null = null;
  auditLogsCursor: string | null = null;

  usersHasMore = false;
  postsHasMore = false;
  paymentsHasMore = false;
  auditLogsHasMore = false;

  usersLoading = false;
  postsLoading = false;
  paymentsLoading = false;
  auditLogsLoading = false;

  usersError = '';
  postsError = '';
  paymentsError = '';
  auditLogsError = '';

  activeSection: AdminSection = 'users';

  ngOnInit(): void {
    this.loadOverview();
    this.loadUsers();
  }

  loadOverview(): void {
    this.overviewLoading = true;
    this.overviewError = '';

    this.service
      .getOverview()
      .pipe(finalize(() => (this.overviewLoading = false)))
      .subscribe({
        next: (result) => (this.overview = result),
        error: (error) => {
          this.overviewError =
            error?.error?.message || 'Unable to load platform statistics.';
        },
      });
  }

  selectSection(section: AdminSection): void {
    this.activeSection = section;

    switch (section) {
      case 'users':
        if (!this.users.length) this.loadUsers();
        break;
      case 'posts':
        if (!this.posts.length) this.loadPosts();
        break;
      case 'payments':
        if (!this.payments.length) this.loadPayments();
        break;
      case 'audit-logs':
        if (!this.auditLogs.length) this.loadAuditLogs();
        break;
    }
  }

  loadUsers(): void {
    if (this.usersLoading) return;

    this.usersLoading = true;
    this.usersError = '';

    this.service
      .getUsers(20, this.usersCursor)
      .pipe(finalize(() => (this.usersLoading = false)))
      .subscribe({
        next: (page: AdminDashboardPage<AdminUser>) => {
          this.users = [...this.users, ...page.data];
          this.usersCursor = page.nextCursor;
          this.usersHasMore = page.hasMore;
        },
        error: (error) => {
          this.usersError =
            error?.error?.message || 'Unable to load users.';
        },
      });
  }

  loadPosts(): void {
    if (this.postsLoading) return;

    this.postsLoading = true;
    this.postsError = '';

    this.service
      .getPosts(20, this.postsCursor)
      .pipe(finalize(() => (this.postsLoading = false)))
      .subscribe({
        next: (page: AdminDashboardPage<AdminPost>) => {
          this.posts = [...this.posts, ...page.data];
          this.postsCursor = page.nextCursor;
          this.postsHasMore = page.hasMore;
        },
        error: (error) => {
          this.postsError =
            error?.error?.message || 'Unable to load posts.';
        },
      });
  }

  loadPayments(): void {
    if (this.paymentsLoading) return;

    this.paymentsLoading = true;
    this.paymentsError = '';

    this.service
      .getPayments(20, this.paymentsCursor)
      .pipe(finalize(() => (this.paymentsLoading = false)))
      .subscribe({
        next: (page: AdminDashboardPage<AdminPayment>) => {
          this.payments = [...this.payments, ...page.data];
          this.paymentsCursor = page.nextCursor;
          this.paymentsHasMore = page.hasMore;
        },
        error: (error) => {
          this.paymentsError =
            error?.error?.message || 'Unable to load payments.';
        },
      });
  }

  loadAuditLogs(): void {
    if (this.auditLogsLoading) return;

    this.auditLogsLoading = true;
    this.auditLogsError = '';

    this.service
      .getAuditLogs(20, this.auditLogsCursor)
      .pipe(finalize(() => (this.auditLogsLoading = false)))
      .subscribe({
        next: (page: AdminDashboardPage<AdminAuditLog>) => {
          this.auditLogs = [...this.auditLogs, ...page.data];
          this.auditLogsCursor = page.nextCursor;
          this.auditLogsHasMore = page.hasMore;
        },
        error: (error) => {
          this.auditLogsError =
            error?.error?.message || 'Unable to load audit logs.';
        },
      });
  }

  retryOverview(): void {
    this.loadOverview();
  }

  retryUsers(): void {
    this.loadUsers();
  }

  retryPosts(): void {
    this.loadPosts();
  }

  retryPayments(): void {
    this.loadPayments();
  }

  retryAuditLogs(): void {
    this.loadAuditLogs();
  }

  trackUser(_index: number, item: AdminUser): string {
    return item.id;
  }

  trackPost(_index: number, item: AdminPost): string {
    return item.id;
  }

  trackPayment(_index: number, item: AdminPayment): string {
    return item.id;
  }

  trackAuditLog(_index: number, item: AdminAuditLog): string {
    return item.id;
  }
}