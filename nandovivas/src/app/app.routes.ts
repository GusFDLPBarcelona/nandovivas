import { Routes } from '@angular/router';
import { ProjectResolver } from './resolvers/project.resolver';
import { ProjectDetailComponent } from './components/project-detail/project-detail.component';
import { ProductDetailComponent } from './components/product-detail/product-detail.component';
import { ProductResolver } from './resolvers/product.resolver';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./components/wellcome/wellcome.component').then((m) => m.WellcomeComponent),
  },
  // Contact NO es una pagina: es una hoja de Material que abre la navbar y que
  // se pinta por encima de cualquier pantalla (ver navbar.component.ts). Aqui
  // habia una ruta `contact` que cargaba el esqueleto que genera el CLI, asi
  // que /contact mostraba «footer works!» en produccion. Sin ruta, cae en el
  // comodin de abajo y va a la home.
  {
    path: 'shop',
    loadComponent: () =>
      import('./components/shop/shop.component').then((m) => m.ShopComponent),
  },
  {
    path: 'cart',
    loadComponent: () =>
      import('./components/cart/cart.component').then((m) => m.CartComponent),
  },
  {
    path: 'checkout',
    loadComponent: () =>
      import('./components/checkout/checkout.component').then((m) => m.CheckoutComponent),
  },
  {
    // Pedido confirmado. Lleva el id de Firestore, no el numero de pedido: el
    // numero es correlativo y se adivinaria restando (ver order-confirmation).
    path: 'order/:id',
    loadComponent: () =>
      import('./components/order-confirmation/order-confirmation.component')
        .then((m) => m.OrderConfirmationComponent),
  },
  {
    // Una sola ruta para los cinco documentos legales: el `slug` decide cual se
    // muestra, y el contenido vive en Firestore (ver legal.component.ts).
    path: 'legal/:slug',
    loadComponent: () =>
      import('./components/legal/legal.component').then((m) => m.LegalComponent),
  },
  {
    path: 'work',
    loadComponent: () =>
      import('./components/work/work.component').then((m) => m.WorkComponent),
  },
  {
    path: 'project-detail/:slug',
    component: ProjectDetailComponent,
    resolve: { project: ProjectResolver }
  },
  {
    path: 'product-detail/:slug',
    component: ProductDetailComponent,
    resolve: { product: ProductResolver }
  },
  {
    // Panel de administración — lazy loaded, solo se descarga al acceder a /haupstadt
    path: 'haupstadt',
    loadChildren: () => import('./haupstadt/haupstadt.routes').then(m => m.haupstadtRoutes)
  },
  {
    path: '**',
    redirectTo: '',
    pathMatch: 'full',
  },
];
