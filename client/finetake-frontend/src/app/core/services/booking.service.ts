import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { environment } from '../../../environments/environment';

import {
  Booking,
  BookingPage,
  CreateBookingRequest,
  PhotographyService,
  PhotographerAvailability,
  AvailabilityException,
  AvailabilityRule,
} from '../models/models';

const B = environment.apiBaseUrl.replace(/\/+$/, '');

@Injectable({
  providedIn: 'root',
})
export class BookingService {
  private readonly http = inject(HttpClient);

  // ==========================================
  // PHOTOGRAPHY SERVICE DISCOVERY
  // ==========================================

  getServices(
    options: {
      category?: string;
      location?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) {
    let params = new HttpParams().set(
      'limit',
      options.limit ?? 12,
    );

    if (options.category) {
      params = params.set('category', options.category);
    }

    if (options.location) {
      params = params.set('location', options.location);
    }

    if (options.cursor) {
      params = params.set('cursor', options.cursor);
    }

    return this.http.get<{
      items: PhotographyService[];
      nextCursor: string | null;
    }>(`${B}/photography-services`, { params });
  }

  getService(id: string) {
    return this.http.get<PhotographyService>(
      `${B}/photography-services/${id}`,
    );
  }

  getAvailability(
    serviceId: string,
    from: string,
    to: string,
  ) {
    const params = new HttpParams()
      .set('from', from)
      .set('to', to);

    return this.http.get<PhotographerAvailability>(
      `${B}/photography-services/${serviceId}/availability`,
      { params },
    );
  }

  // ==========================================
  // CUSTOMER BOOKINGS
  // ==========================================

  createBooking(payload: CreateBookingRequest) {
    return this.http.post<Booking>(
      `${B}/bookings`,
      payload,
    );
  }

  getMyBookings(limit = 20, cursor?: string | null) {
    let params = new HttpParams().set('limit', limit);

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return this.http.get<BookingPage>(
      `${B}/bookings/me`,
      { params },
    );
  }

  getBooking(id: string) {
    return this.http.get<Booking>(
      `${B}/bookings/${id}`,
    );
  }

  cancelBooking(id: string, reason?: string) {
    return this.http.patch<Booking>(
      `${B}/bookings/${id}/cancel`,
      { reason },
    );
  }

  // ==========================================
  // PHOTOGRAPHER BOOKING MANAGEMENT
  // ==========================================

  acceptBooking(id: string) {
    return this.http.patch<Booking>(
      `${B}/bookings/${id}/accept`,
      {},
    );
  }

  rejectBooking(id: string, reason?: string) {
    return this.http.patch<Booking>(
      `${B}/bookings/${id}/reject`,
      { reason },
    );
  }

  startBooking(id: string) {
    return this.http.patch<Booking>(
      `${B}/bookings/${id}/start`,
      {},
    );
  }

  completeBooking(id: string) {
    return this.http.patch<Booking>(
      `${B}/bookings/${id}/complete`,
      {},
    );
  }

  getPhotographerBookings(limit = 20, cursor?: string) {
    let params = new HttpParams().set('limit', limit);
  
    if (cursor) {
      params = params.set('cursor', cursor);
    }
  
    return this.http.get<BookingPage>(`${B}/bookings/me`, {
      params,
    });
  }

  getAvailabilityRules() {
    return this.http.get<AvailabilityRule[]>(`${B}/availability/me/rules`);
  }
  
  createAvailabilityRule(payload: {
    dayOfWeek: number;
    startMinute: number;
    endMinute: number;
    isActive?: boolean;
  }) {
    return this.http.post<AvailabilityRule>(
      `${B}/availability/me/rules`,
      payload,
    );
  }
  
  deleteAvailabilityRule(id: string) {
    return this.http.delete<void>(
      `${B}/availability/me/rules/${id}`,
    );
  }
  
  getAvailabilityExceptions() {
    return this.http.get<AvailabilityException[]>(
      `${B}/availability/me/exceptions`,
    );
  }
  
  createAvailabilityException(payload: {
    startAt: string;
    endAt: string;
    isAvailable: boolean;
    reason?: string;
  }) {
    return this.http.post<AvailabilityException>(
      `${B}/availability/me/exceptions`,
      payload,
    );
  }
  
  deleteAvailabilityException(id: string) {
    return this.http.delete<void>(
      `${B}/availability/me/exceptions/${id}`,
    );
  }
}