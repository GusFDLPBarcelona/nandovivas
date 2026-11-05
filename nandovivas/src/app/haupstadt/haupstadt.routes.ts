import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
// Las pantallas que acumulan cambios hasta pulsar «Guardar» llevan
// `canDeactivate`. Sin él, salir de una de ellas tira lo escrito sin decir
// nada: pasó el 4 de noviembre con las tarifas de envío.
import { cambiosSinGuardarGuard } from './guards/cambios-sin-guardar.guard';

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
        loadComponent: () => import('./components/welcome-form/welcome-form.component').then(m => m.WelcomeFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'carousel/:id',
        loadComponent: () => import('./components/welcome-form/welcome-form.component').then(m => m.WelcomeFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'work',
        loadComponent: () => import('./components/work-list/work-list.component').then(m => m.WorkListComponent)
      },
      {
        path: 'work/new',
        loadComponent: () => import('./components/work-form/work-form.component').then(m => m.WorkFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'work/:id',
        loadComponent: () => import('./components/work-form/work-form.component').then(m => m.WorkFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'envios',
        loadComponent: () => import('./components/shipping-settings/shipping-settings.component').then(m => m.ShippingSettingsComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        // Los cinco textos legales. El contenido vive en Firestore, igual que
        // el catálogo, para que Nando los mantenga sin pedir un despliegue.
        path: 'legal',
        loadComponent: () => import('./components/legal-admin/legal-admin.component').then(m => m.LegalAdminComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'shop',
        loadComponent: () => import('./components/shop-list/shop-list.component').then(m => m.ShopListComponent)
      },
      {
        path: 'shop/new',
        loadComponent: () => import('./components/shop-form/shop-form.component').then(m => m.ShopFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'shop/:id',
        loadComponent: () => import('./components/shop-form/shop-form.component').then(m => m.ShopFormComponent),
        canDeactivate: [cambiosSinGuardarGuard]
      }
    ]
  }
];
