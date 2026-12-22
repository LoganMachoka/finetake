// my-services.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { PhotographyService } from '../../../core/models/models';
import { BookingService } from '../../../core/services/booking.service';
import { Toast } from '../../../core/services/toast.service';
import { EmptyComponent } from '../../../shared/ui';

@Component({
  selector: 'ft-my-services',
  standalone: true,
  imports: [CommonModule, EmptyComponent],
  templateUrl: './my-services.component.html',
})
export class MyServicesComponent implements OnInit {
  private readonly bookingService = inject(BookingService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);

  services = signal<PhotographyService[]>([]);
  loading = signal(true);
  actionLoading = signal<string | null>(null);
  errorMessage = signal('');

  ngOnInit(): void {
    void this.loadServices();
  }

  async loadServices(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');

    try {
      const services = await firstValueFrom(
        this.bookingService.getMyPhotographyServices(),
      );

      this.services.set(services ?? []);
    } catch (error) {
      this.errorMessage.set('Could not load your services. Please try again.');
      this.toast.error(error, 'Could not load your services.');
    } finally {
      this.loading.set(false);
    }
  }

  createService(): void {
    void this.router.navigate(['/photographer/services/new']);
  }

  viewService(service: PhotographyService): void {
    void this.router.navigate(['/services', service.id]);
  }

  async publishService(service: PhotographyService): Promise<void> {
    if (this.actionLoading()) return;

    this.actionLoading.set(service.id);

    try {
      await firstValueFrom(
        this.bookingService.publishPhotographyService(service.id),
      );

      this.toast.show('Your service has been published.', 'ok');
      await this.loadServices();
    } catch (error) {
      this.toast.error(error, 'Could not publish this service.');
    } finally {
      this.actionLoading.set(null);
    }
  }

  async archiveService(service: PhotographyService): Promise<void> {
    if (this.actionLoading()) return;

    const confirmed = window.confirm(
      `Are you sure you want to archive "${service.title}"? It will no longer appear in public service discovery.`,
    );

    if (!confirmed) return;

    this.actionLoading.set(service.id);

    try {
      await firstValueFrom(
        this.bookingService.archivePhotographyService(service.id),
      );

      this.toast.show('Service archived successfully.', 'ok');
      await this.loadServices();
    } catch (error) {
      this.toast.error(error, 'Could not archive this service.');
    } finally {
      this.actionLoading.set(null);
    }
  }

  getPublishedCount(): number {
    return this.services().filter(
      (service) => service.status === 'PUBLISHED',
    ).length;
  }
  
  getDraftCount(): number {
    return this.services().filter(
      (service) => service.status === 'DRAFT',
    ).length;
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'PUBLISHED':
        return 'bg-gold/10 text-gold-dark ring-gold/20';
      case 'ARCHIVED':
        return 'bg-ink/5 text-mist ring-ink/10';
      default:
        return 'bg-ink/5 text-ink/70 ring-ink/10';
    }
  }

  editService(service: PhotographyService): void {
    void this.router.navigate([
      '/photographer/services',
      service.id,
      'edit',
    ]);
  }

  getPackageCount(service: PhotographyService): number {
    return service.packages?.length ?? 0;
  }

  trackByService(_index: number, service: PhotographyService): string {
    return service.id;
  }
}