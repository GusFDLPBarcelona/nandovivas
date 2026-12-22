import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { ProjectsService } from '../../../services/projects.service';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { ProductsService } from '../../../services/products.service';
import { ShippingService } from '../../../services/shipping.service';
import { PedidoPanel } from '../../../interfaces/order';
import { OrdersAdminService, faseDe } from '../../services/orders-admin.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit {
  private projectsService = inject(ProjectsService);
  private galleryService  = inject(WellcomeGalleryService);
  private productsService = inject(ProductsService);
  private shippingService = inject(ShippingService);
  private ordersService   = inject(OrdersAdminService);

  /** `null` mientras no se sabe. Nunca un 0 de relleno: parecería que no hay
   *  ventas cuando lo que pasa es que no han cargado. */
  private pedidos = signal<PedidoPanel[] | null>(null);
  pedidosError = signal(false);

  recuento = computed(() => {
    const pedidos = this.pedidos();
    if (!pedidos) return null;
    const cuantos = (fase: string) => pedidos.filter(p => faseDe(p) === fase).length;
    return { nuevos: cuantos('nuevo'), preparacion: cuantos('preparacion'), enviados: cuantos('enviado') };
  });

  /** Las notas con estrella de TODOS los pedidos, enviados incluidos: una nota
   *  importante sigue ahí mientras la estrella siga puesta. Las más recientes
   *  primero; la heredada, que no tiene fecha, al final. */
  notasImportantes = computed(() => {
    const pedidos = this.pedidos();
    if (!pedidos) return null;
    const hora = (iso: string | null) => (iso ? Date.parse(iso) : 0);
    // `?? []`: Inicio es la primera pantalla; si el servidor aún no manda notas,
    // que falte esta tarjeta no debe llevarse por delante las demás.
    return pedidos
      .flatMap(p => (p.notas ?? []).filter(n => n.importante).map(n => ({ ...n, numero: p.numero })))
      .sort((a, b) => hora(b.fecha) - hora(a.fecha));
  });

  /** Cuántas notas se enseñan en la tarjeta; el resto va en «+ N más». Con una
   *  sola, la tarjeta mide lo mismo que las demás; con dos, ya crece. */
  readonly NOTAS_EN_TARJETA = 1;

  notasSinMostrar = computed(() => Math.max(0, (this.notasImportantes()?.length ?? 0) - this.NOTAS_EN_TARJETA));

  /** «23/12», o nada en la nota heredada. */
  fechaCorta(iso: string | null): string {
    return iso ? new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) : '';
  }

  async ngOnInit() {
    try {
      this.pedidos.set(await this.ordersService.listar());
    } catch {
      this.pedidosError.set(true);
    }
  }

  projectCount = toSignal(
    this.projectsService.getProjects().pipe(map(p => p.length)),
    { initialValue: 0 }
  );

  carouselCount = toSignal(
    this.galleryService.getGalleryItems().pipe(map(g => g.length)),
    { initialValue: 0 }
  );

  productCount = toSignal(
    this.productsService.getProducts().pipe(map(ps => ps.filter(p => p.active).length)),
    { initialValue: 0 }
  );

  shippingZoneCount = toSignal(
    this.shippingService.getSettings().pipe(map(s => s?.zonas?.length ?? 0)),
    { initialValue: 0 }
  );
}
