import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LineaPedido, PedidoPanel } from '../../../interfaces/order';
import { nombrePais } from '../../../shared/countries';
import { OrdersAdminService } from '../../services/orders-admin.service';

@Component({
  selector: 'app-orders-list',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './orders-list.component.html',
  styleUrl: './orders-list.component.css'
})
export class OrdersListComponent implements OnInit {
  private ordersService = inject(OrdersAdminService);

  pedidos = signal<PedidoPanel[]>([]);
  cargando = signal(true);
  error = signal('');

  /** El pedido desplegado. Uno cada vez, para no mezclar direcciones. */
  abiertoId = signal<string | null>(null);
  /** El pedido cuya dirección se acaba de copiar. */
  copiadoId = signal<string | null>(null);

  /** Por enviar, el más antiguo arriba: es el cliente que más lleva esperando. */
  porEnviar = computed(() => this.pedidos().filter(p => p.estado !== 'enviado').reverse());
  enviados = computed(() => this.pedidos().filter(p => p.estado === 'enviado'));

  ngOnInit() {
    this.cargar();
  }

  async cargar() {
    this.cargando.set(true);
    this.error.set('');
    try {
      this.pedidos.set(await this.ordersService.listar());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se han podido cargar los pedidos.');
    } finally {
      this.cargando.set(false);
    }
  }

  alternar(id: string) {
    this.abiertoId.update(actual => (actual === id ? null : id));
    this.copiadoId.set(null);
  }

  /** Sin `DatePipe`: usarlo aquí metía 14 kB en la carga inicial de la tienda. */
  fecha(iso: string | null): string {
    return iso
      ? new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : '';
  }

  euros(centimos: number): string {
    return (centimos / 100).toFixed(2).replace('.', ',') + ' €';
  }

  variante(linea: LineaPedido): string {
    return [linea.color, linea.size].filter(Boolean).join(' · ');
  }

  /** La dirección como se escribe en un paquete, línea a línea. */
  direccion(p: PedidoPanel): string[] {
    const d = p.direccion;
    return [
      p.cliente.nombre,
      d.linea1,
      d.linea2,
      `${d.codigoPostal} ${d.ciudad}`.trim(),
      nombrePais(d.pais),
    ].filter(Boolean);
  }

  async copiarDireccion(p: PedidoPanel) {
    try {
      await navigator.clipboard.writeText(this.direccion(p).join('\n'));
      this.copiadoId.set(p.id);
    } catch {
      // Sin permiso, o sin https (el móvil contra el servidor local). La
      // dirección sigue en pantalla y se puede seleccionar a mano.
      this.copiadoId.set(null);
    }
  }
}
