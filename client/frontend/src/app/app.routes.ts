import { Routes } from '@angular/router';
import { authGuard, creatorGuard } from './core/guards';
import { DmInboxComponent } from './features/messages/dm-inbox.component';
import { photographerGuard } from './features/photographer-dashboard/photographer-dashboard.guard';
import { editorGuard } from './features/editor-dashboard/pages/editor-dashboard/editor-dashboard.guard';
import { studioDashboardGuard } from './features/studio-dashboard/pages/studio-dashboard/studio-dashboard.guard';
import { adminDashboardGuard } from './features/admin-dashboard/admin-dashboard.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/auth.page').then((m) => m.AuthPage),
    data: { mode: 'login' },
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/auth.page').then((m) => m.AuthPage),
    data: { mode: 'register' },
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/feed/feed.page').then((m) => m.FeedPage),
      },
      {
        path: 'discover',
        loadComponent: () =>
          import('./features/discover/discover.page').then(
            (m) => m.DiscoverPage
          ),
      },
      {
        path: 'creator/:handle',
        loadComponent: () =>
          import('./features/creator/creator.page').then((m) => m.CreatorPage),
      },
      {
        path: 'gallery/:id',
        loadComponent: () =>
          import('./features/gallery/gallery.page').then((m) => m.GalleryPage),
      },
      {
        path: 'my-photos',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/photos/my-photos.page').then(
            (m) => m.MyPhotosPage
          ),
      },

      {
        path: 'shared-galleries',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/photos/shared-galleries/shared-galleries.page').then(
            (m) => m.SharedGalleriesPage
          ),
      },
      {
        path: 'saved',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/feed/saved.page').then((m) => m.SavedPage),
      },
      {
        path: 'create',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/compose/compose.page').then((m) => m.ComposePage),
      },
      {
        path: 'studio',
        canActivate: [authGuard, creatorGuard],
        loadComponent: () =>
          import('./features/studio/studio.page').then((m) => m.StudioPage),
      },
      {
        path: 'stories',
        loadComponent: () =>
          import('./features/stories/stories.component').then(
            (m) => m.StoriesComponent
          ),
      },

      {
        path: 'messages',
        component: DmInboxComponent,
        canActivate: [authGuard],
      },
      {
        path: 'compose',
        loadComponent: () =>
          import('./features/compose/compose.page').then((m) => m.ComposePage),
        canActivate: [authGuard],
      },
      {
        path: 'compose/:id',
        loadComponent: () =>
          import('./features/compose/compose.page').then((m) => m.ComposePage),
        canActivate: [authGuard],
      },
      {
        path: 'notifications',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/notifications/notification-list.component').then(
            (m) => m.NotificationListComponent
          ),
      },

      {
        path: 'photographer/dashboard',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import(
            './features/photographer-dashboard/pages/photographer-dashboard/photographer-dashboard.component'
          ).then((m) => m.PhotographerDashboardComponent),
      },

      {
        path: 'editor/dashboard',
        canActivate: [authGuard, editorGuard],
        loadComponent: () =>
          import(
            './features/editor-dashboard/pages/editor-dashboard/editor-dashboard.component'
          ).then((m) => m.EditorDashboardComponent),
      },
      {
        path: 'studio/dashboard',
        canActivate: [authGuard, studioDashboardGuard],
        loadComponent: () =>
          import(
            './features/studio-dashboard/pages/studio-dashboard/studio-dashboard.component'
          ).then((m) => m.StudioDashboardComponent),
      },
      {
        path: 'admin/dashboard',
        canActivate: [authGuard, adminDashboardGuard],
        loadComponent: () =>
          import(
            './features/admin-dashboard/pages/admin-dashboard/admin-dashboard.component'
          ).then((m) => m.AdminDashboardComponent),
      },

      {
        path: 'services',
        loadComponent: () =>
          import('./features/bookings/pages/service-discovery/service-discovery.component')
            .then(m => m.ServiceDiscoveryComponent),
      },
      {
        path: 'services/:id',
        loadComponent: () =>
          import('./features/bookings/pages/service-detail/service-detail.component')
            .then(m => m.ServiceDetailComponent),
      },
      {
        path: 'bookings',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/bookings/pages/my-bookings/my-bookings.component')
            .then(m => m.MyBookingsComponent),
      },
      {
        path: 'photographer/bookings',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import('./features/bookings/pages/photographer-bookings/photographer-bookings.component')
            .then(m => m.PhotographerBookingsComponent),
      },

      {
        path: 'photographer/availability',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import(
            './features/bookings/pages/photographer-availability/photographer-availability.component'
          ).then((m) => m.PhotographerAvailabilityComponent),
      },

      {
        path: 'photographer/services/new',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import(
            './features/photographer-services/create-service.component'
          ).then((m) => m.CreateServiceComponent),
      },

      {
        path: 'photographer/services',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import(
            './features/photographer-services/my-services/my-services.component'
          ).then((m) => m.MyServicesComponent),
      },

      {
        path: 'photographer/services/:id/edit',
        canActivate: [authGuard, photographerGuard],
        loadComponent: () =>
          import(
            './features/photographer-services/edit-service/edit-service.component'
          ).then((m) => m.EditServiceComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
