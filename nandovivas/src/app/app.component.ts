import { Component, inject, signal, computed } from '@angular/core';
import { Router, NavigationEnd, RouterOutlet } from '@angular/router';
import { NavbarComponent } from './components/navbar/navbar.component';
import { FooterComponent } from './components/footer/footer.component';
import { CommonModule } from '@angular/common';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, FooterComponent, CommonModule],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
})
export class AppComponent {
  title = 'nandovivas';
  router = inject(Router);

  // Signal con la URL actual — se inicializa con la URL de entrada
  private currentUrl = signal(this.router.url);

  // La navbar del portfolio solo se muestra fuera del panel admin
  showNavbar = computed(() => !this.currentUrl().startsWith('/haupstadt'));

  // El pie con los enlaces legales solo sale en la parte de tienda, y la lista
  // es de permitidos y no de excluidos A PROPOSITO: asi una ruta nueva no
  // hereda el pie sin que nadie lo haya decidido.
  //
  // Fuera quedan tres sitios, cada uno por su motivo:
  //
  //   - La home, un carrusel a pantalla completa con `overflow: hidden`. Un pie
  //     debajo le anadiria un scroll a una pantalla disenada para no tenerlo.
  //   - Work y las fichas de proyecto. Son el portfolio, no la tienda:
  //     «Shipping & Returns» bajo una galeria de obra habla de un carrito que
  //     ahi no existe. Los documentos que si aplican a todo el sitio
  //     --privacidad, cookies y aviso legal-- se alcanzan desde la hoja de
  //     Contact, que la navbar abre en cualquier pagina.
  //   - El panel, que tiene su propia navegacion.
  //   - La ficha de producto. Su `.product-layout` mide exactamente el alto de
  //     la ventana (`100vh` menos los paddings) y la columna de informacion
  //     scrollea por dentro con la barra oculta. Es una pieza que costo
  //     resolver (ver memoria, seccion 26) y un pie debajo le anade un scroll
  //     de pagina a algo disenado para no tenerlo.
  //   - Las paginas legales. Tienen arriba su propia fila de navegacion con
  //     los mismos cinco enlaces, y ademas subraya en cual estas. El pie
  //     repetiria esa lista al final de la pagina, peor y a 106px de aire del
  //     ultimo renglon.
  private readonly RUTAS_CON_PIE = [
    '/shop',
    '/cart',
    '/checkout',
    '/order',
  ];

  showFooter = computed(() => {
    // Sin parametros ni ancla: `/shop?x=1` tiene que contar igual que `/shop`.
    const url = this.currentUrl().split('?')[0].split('#')[0];
    return this.RUTAS_CON_PIE.some((r) => url === r || url.startsWith(r + '/'));
  });

  constructor() {
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe((e) => {
      this.currentUrl.set((e as NavigationEnd).urlAfterRedirects);
    });
  }
}
