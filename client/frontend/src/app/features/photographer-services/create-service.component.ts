import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { BookingService } from '../../core/services/booking.service';
import { Toast } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import {
  AvatarComponent,
  VerifiedComponent,
} from '../../shared/ui';

interface ServicePackageForm {
  name: string;
  description: string;
  priceKes: number | null;
  durationMinutes: number;
  maxEditedPhotos: number | null;
  includesTravel: boolean;
  deliverablesText: string;
}

interface Creator {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  verified: boolean;
  followerCount: number;
  isFollowing: boolean;
}

@Component({
  selector: 'ft-create-service',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IconComponent,
    AvatarComponent,
    VerifiedComponent,
  ],
  templateUrl: './create-service.component.html',
})
export class CreateServiceComponent {
  private readonly bookingService = inject(BookingService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);

  readonly saving = signal(false);
  readonly publishAfterCreate = signal(true);

  // Right rail creators
  readonly creators = signal<Creator[]>([]);

  readonly categories = [
    'WEDDING',
    'PORTRAIT',
    'EVENT',
    'FASHION',
    'PRODUCT',
    'COMMERCIAL',
    'BIRTHDAY',
    'FAMILY',
    'SPORTS',
    'OTHER',
  ];

  serviceForm = {
    title: '',
    description: '',
    category: '',
    location: '',
  };

  packages: ServicePackageForm[] = [
    this.createEmptyPackage(),
  ];

  private createEmptyPackage(): ServicePackageForm {
    return {
      name: '',
      description: '',
      priceKes: null,
      durationMinutes: 60,
      maxEditedPhotos: 10,
      includesTravel: false,
      deliverablesText: '',
    };
  }

  follow(creator: Creator): void {
    this.creators.update((list) =>
      list.map((c) =>
        c.id === creator.id ? { ...c, isFollowing: !c.isFollowing } : c,
      ),
    );
  }

  addPackage(): void {
    if (this.packages.length >= 5) {
      this.toast.show('You can add a maximum of five packages.', 'err');
      return;
    }

    this.packages = [
      ...this.packages,
      this.createEmptyPackage(),
    ];
  }

  removePackage(index: number): void {
    if (this.packages.length === 1) {
      this.toast.show('A service must have at least one package.', 'err');
      return;
    }

    this.packages = this.packages.filter((_, i) => i !== index);
  }

  private validateForm(): boolean {
    if (
      this.serviceForm.title.trim().length < 3 ||
      this.serviceForm.title.trim().length > 120
    ) {
      this.toast.show('Service title must contain 3–120 characters.', 'err');
      return false;
    }

    if (
      this.serviceForm.description.trim().length < 10 ||
      this.serviceForm.description.trim().length > 2000
    ) {
      this.toast.show('Description must contain 10–2000 characters.', 'err');
      return false;
    }

    if (!this.serviceForm.category) {
      this.toast.show('Please select a service category.', 'err');
      return false;
    }

    if (this.serviceForm.location.trim().length > 120) {
      this.toast.show('Location cannot exceed 120 characters.', 'err');
      return false;
    }

    for (let i = 0; i < this.packages.length; i++) {
      const pkg = this.packages[i];

      if (pkg.name.trim().length < 3 || pkg.name.trim().length > 100) {
        this.toast.show(`Package ${i + 1}: enter a valid package name.`, 'err');
        return false;
      }

      if (
        !pkg.priceKes ||
        !Number.isInteger(pkg.priceKes) ||
        pkg.priceKes < 100 ||
        pkg.priceKes > 10_000_000
      ) {
        this.toast.show(`Package ${i + 1}: price must be at least KSh 100.`, 'err');
        return false;
      }

      if (
        !Number.isInteger(pkg.durationMinutes) ||
        pkg.durationMinutes < 30 ||
        pkg.durationMinutes > 1440
      ) {
        this.toast.show(`Package ${i + 1}: duration must be 30–1440 minutes.`, 'err');
        return false;
      }

      if (
        pkg.description.trim().length > 1000 ||
        (pkg.maxEditedPhotos !== null &&
          (!Number.isInteger(pkg.maxEditedPhotos) ||
            pkg.maxEditedPhotos < 0))
      ) {
        this.toast.show(`Package ${i + 1}: check the package details.`, 'err');
        return false;
      }
    }

    return true;
  }

  async submit(): Promise<void> {
    if (this.saving()) return;
    if (!this.validateForm()) return;

    this.saving.set(true);

    try {
      // 1. Create the service as a draft.
      const service = await firstValueFrom(
        this.bookingService.createPhotographyService({
          title: this.serviceForm.title.trim(),
          description: this.serviceForm.description.trim(),
          category: this.serviceForm.category,
          ...(this.serviceForm.location.trim()
            ? { location: this.serviceForm.location.trim() }
            : {}),
        }),
      );

      // 2. Create the packages.
      for (const pkg of this.packages) {
        const deliverables = pkg.deliverablesText
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 30);

        await firstValueFrom(
          this.bookingService.addPhotographyServicePackage(
            service.id,
            {
              name: pkg.name.trim(),
              ...(pkg.description.trim()
                ? { description: pkg.description.trim() }
                : {}),
              priceKes: Number(pkg.priceKes),
              durationMinutes: Number(pkg.durationMinutes),
              ...(pkg.maxEditedPhotos !== null
                ? { maxEditedPhotos: Number(pkg.maxEditedPhotos) }
                : {}),
              includesTravel: pkg.includesTravel,
              deliverables,
            },
          ),
        );
      }

      // 3. Publish only after all packages have been created.
      if (this.publishAfterCreate()) {
        await firstValueFrom(
          this.bookingService.publishPhotographyService(service.id),
        );
      }

      this.toast.show(
        this.publishAfterCreate()
          ? 'Your photography service is now published!'
          : 'Your photography service has been saved as a draft.',
        'ok',
      );

      await this.router.navigate(['/photographer/dashboard']);
    } catch (error) {
      console.error('Service creation failed:', error);

      this.toast.error(
        error,
        'Could not complete service creation. Your service may have been saved as a draft. Check your services before trying again.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  cancel(): void {
    this.router.navigate(['/photographer/dashboard']);
  }
}