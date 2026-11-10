// edit-service.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { PhotographyServicePackage, PhotographyService } from '../../../core/models/models';
import { BookingService } from '../../../core/services/booking.service';
import { Toast } from '../../../core/services/toast.service';
import { EmptyComponent } from '../../../shared/ui';

interface EditablePackage extends PhotographyServicePackage {
  deliverablesText: string;
}

interface NewPackageForm {
  name: string;
  description: string;
  priceKes: number | null;
  durationMinutes: number;
  maxEditedPhotos: number | null;
  includesTravel: boolean;
  deliverablesText: string;
}

@Component({
  selector: 'ft-edit-service',
  standalone: true,
  imports: [CommonModule, FormsModule, EmptyComponent],
  templateUrl: './edit-service.component.html',
})
export class EditServiceComponent implements OnInit {
  private readonly bookingService = inject(BookingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);

  service = signal<PhotographyService | null>(null);
  packages: EditablePackage[] = [];

  loading = signal(true);
  savingService = signal(false);
  savingPackage = signal<string | null>(null);
  deletingPackage = signal<string | null>(null);
  addingPackage = signal(false);
  errorMessage = signal('');

  serviceForm = {
    title: '',
    description: '',
    category: '',
    location: '',
  };

  newPackage: NewPackageForm = this.emptyPackageForm();

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');

    if (!id) {
      this.errorMessage.set('Invalid service ID.');
      this.loading.set(false);
      return;
    }

    void this.loadService(id);
  }

  async loadService(id: string): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');

    try {
      const result = await firstValueFrom(
        this.bookingService.getPhotographyService(id),
      );

      this.service.set(result);

      this.serviceForm = {
        title: result.title,
        description: result.description,
        category: result.category,
        location: result.location ?? '',
      };

      this.packages = (result.packages ?? []).map((pkg) => ({
        ...pkg,
        deliverablesText: (pkg.deliverables ?? []).join('\n'),
      }));
    } catch (error) {
      this.errorMessage.set('Could not load this service.');
      this.toast.error(error, 'Could not load this service.');
    } finally {
      this.loading.set(false);
    }
  }

  async saveService(): Promise<void> {
    const current = this.service();

    if (!current || this.savingService()) return;

    const title = this.serviceForm.title.trim();
    const description = this.serviceForm.description.trim();
    const category = this.serviceForm.category.trim();
    const location = this.serviceForm.location.trim();

    if (title.length < 3 || title.length > 120) {
      this.toast.show('Service title must be between 3 and 120 characters.', 'err');
      return;
    }

    if (description.length < 10 || description.length > 2000) {
      this.toast.show(
        'Description must be between 10 and 2000 characters.',
        'err',
      );
      return;
    }

    if (category.length < 2 || category.length > 60) {
      this.toast.show('Please enter a valid service category.', 'err');
      return;
    }

    if (location.length > 120) {
      this.toast.show('Location cannot exceed 120 characters.', 'err');
      return;
    }

    this.savingService.set(true);

    try {
      const updated = await firstValueFrom(
        this.bookingService.updatePhotographyService(current.id, {
          title,
          description,
          category,
          location: location || undefined,
        }),
      );

      this.service.set({
        ...current,
        ...updated,
        packages: current.packages,
      });

      this.toast.show('Service details updated successfully.', 'ok');
    } catch (error) {
      this.toast.error(error, 'Could not update service details.');
    } finally {
      this.savingService.set(false);
    }
  }

  async savePackage(pkg: EditablePackage): Promise<void> {
    const current = this.service();

    if (!current || this.savingPackage()) return;

    const basePayload = this.buildPackagePayload(pkg);

    if (!basePayload) return;
    
    const payload = {
      ...basePayload,
      isActive: pkg.isActive,
    };

    this.savingPackage.set(pkg.id);

    try {
      const updated = await firstValueFrom(
        this.bookingService.updatePhotographyServicePackage(
          current.id,
          pkg.id,
          payload,
        ),
      );

      this.packages = this.packages.map((item) =>
        item.id === pkg.id
          ? {
              ...updated,
              deliverablesText: (updated.deliverables ?? []).join('\n'),
            }
          : item,
      );

      this.toast.show('Package updated successfully.', 'ok');
    } catch (error) {
      this.toast.error(error, 'Could not update this package.');
    } finally {
      this.savingPackage.set(null);
    }
  }

  async addPackage(): Promise<void> {
    const current = this.service();

    if (!current || this.addingPackage()) return;

    const payload = this.buildPackagePayload(this.newPackage);

    if (!payload) return;

    this.addingPackage.set(true);

    try {
      const created = await firstValueFrom(
        this.bookingService.addPhotographyServicePackage(
          current.id,
          payload,
        ),
      );

      this.packages = [
        ...this.packages,
        {
          ...created,
          deliverablesText: (created.deliverables ?? []).join('\n'),
        },
      ];

      this.newPackage = this.emptyPackageForm();

      this.toast.show('Package added successfully.', 'ok');
    } catch (error) {
      this.toast.error(error, 'Could not add this package.');
    } finally {
      this.addingPackage.set(false);
    }
  }

  async deletePackage(pkg: EditablePackage): Promise<void> {
    const current = this.service();

    if (!current || this.deletingPackage()) return;

    const confirmed = window.confirm(
      `Delete the "${pkg.name}" package? This action cannot be undone.`,
    );

    if (!confirmed) return;

    this.deletingPackage.set(pkg.id);

    try {
      await firstValueFrom(
        this.bookingService.deletePhotographyServicePackage(
          current.id,
          pkg.id,
        ),
      );

      this.packages = this.packages.filter(
        (item) => item.id !== pkg.id,
      );

      this.toast.show('Package deleted successfully.', 'ok');
    } catch (error) {
      this.toast.error(error, 'Could not delete this package.');
    } finally {
      this.deletingPackage.set(null);
    }
  }

  private buildPackagePayload(
    form: EditablePackage | NewPackageForm,
  ): {
    name: string;
    description?: string;
    priceKes: number;
    durationMinutes: number;
    maxEditedPhotos?: number;
    includesTravel?: boolean;
    deliverables?: string[];
  } | null {
    const name = form.name.trim();
    const description = form.description?.trim() ?? '';
    const priceKes = Number(form.priceKes);
    const durationMinutes = Number(form.durationMinutes);
    const maxEditedPhotos =
      form.maxEditedPhotos === null || form.maxEditedPhotos === undefined
        ? undefined
        : Number(form.maxEditedPhotos);

    if (name.length < 3 || name.length > 100) {
      this.toast.show('Package name must be between 3 and 100 characters.', 'err');
      return null;
    }

    if (!Number.isInteger(priceKes) || priceKes < 100 || priceKes > 10000000) {
      this.toast.show('Package price must be between KES 100 and 10,000,000.', 'err');
      return null;
    }

    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 30 ||
      durationMinutes > 1440
    ) {
      this.toast.show('Duration must be between 30 and 1440 minutes.', 'err');
      return null;
    }

    if (description.length > 1000) {
      this.toast.show('Package description cannot exceed 1000 characters.', 'err');
      return null;
    }

    if (
      maxEditedPhotos !== undefined &&
      (!Number.isInteger(maxEditedPhotos) || maxEditedPhotos < 0)
    ) {
      this.toast.show('Maximum edited photos must be zero or more.', 'err');
      return null;
    }

    const deliverables = form.deliverablesText
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);

    if (deliverables.length > 30) {
      this.toast.show('A package can have a maximum of 30 deliverables.', 'err');
      return null;
    }

    return {
      name,
      description: description || undefined,
      priceKes,
      durationMinutes,
      maxEditedPhotos,
      includesTravel: form.includesTravel,
      deliverables,
    };
  }

  private emptyPackageForm(): NewPackageForm {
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

  goBack(): void {
    void this.router.navigate(['/photographer/services']);
  }
}