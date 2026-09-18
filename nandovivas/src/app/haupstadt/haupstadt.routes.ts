import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const haupstadtRoutes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./components/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: '',
    loadComponent: () => import('./components/layout/layout.component').then(m => m.LayoutComponent),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./components/dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'carousel',
        loadComponent: () => import('./components/welcome-list/welcome-list.component').then(m => m.WelcomeListComponent)
      },
      {
        path: 'carousel/new',
        loadComponent: () => import('./components/welcome-form/welcome-form.component').then(m => m.WelcomeFormComponent)
      },
      {
        path: 'carousel/:id',
        loadComponent: () => import('./components/welcome-form/welcome-form.component').then(m => m.WelcomeFormComponent)
      },
      {
        path: 'work',
        loadComponent: () => import('./components/work-list/work-list.component').then(m => m.WorkListComponent)
      },
      {
        path: 'work/new',
        loadComponent: () => import('./components/work-form/work-form.component').then(m => m.WorkFormComponent)
      },
      {
        path: 'work/:id',
        loadComponent: () => import('./components/work-form/work-form.component').then(m => m.WorkFormComponent)
      },
      {
        path: 'envios',
        loadComponent: () => import('./components/shipping-settings/shipping-settings.component').then(m => m.ShippingSettingsComponent)
      },
      {
        path: 'shop',
        loadComponent: () => import('./components/shop-list/shop-list.component').then(m => m.ShopListComponent)
      },
      {
        // Herramienta de un solo uso: separar los detalles tecnicos de las fichas
        // antiguas. Va antes de 'shop/:id' para que la ruta no se tome por un id.
        path: 'shop/migracion',
        loadComponent: () => import('./components/migration/migration.component').then(m => m.MigrationComponent)
      },
      {
        path: 'shop/new',
        loadComponent: () => import('./components/shop-form/shop-form.component').then(m => m.ShopFormComponent)
      },
      {
        path: 'shop/:id',
        loadComponent: () => import('./components/shop-form/shop-form.component').then(m => m.ShopFormComponent)
      }
    ]
  }
];
