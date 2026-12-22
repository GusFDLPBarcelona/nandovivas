import { Component, ElementRef, HostListener, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';
import { LineaPedido, PedidoPanel } from '../../../interfaces/order';
import { nombrePais } from '../../../shared/countries';
import { EtiquetaService } from '../../services/etiqueta.service';
import { OrdersAdminService, faseDe } from '../../services/orders-admin.service';

/** Lo que Nando escribe en un pedido, mientras no lo guarda. */
interface Borrador {
  seguimiento: string;
  nota: string;
}

@Component({
  selector: 'app-orders-list',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './orders-list.component.html',
  styleUrl: './orders-list.component.css'
})
export class OrdersListComponent implements OnInit, PantallaConCambios {
  private ordersService = inject(OrdersAdminService);
  private etiqueta = inject(EtiquetaService);

  pedidos = signal<PedidoPanel[]>([]);
  cargando = signal(true);
  error = signal('');

  /** El pedido desplegado. Uno cada vez, para no mezclar direcciones. */
  abiertoId = signal<string | null>(null);
  /** El pedido cuya dirección se acaba de copiar. */
  copiadoId = signal<string | null>(null);

  /** Solo los pedidos tocados. Sobreviven a plegar el pedido y a «Actualizar». */
  borradores = signal<Record<string, Borrador>>({});
  /** El pedido que pide confirmación antes de marcarlo como enviado. */
  confirmandoId = signal<string | null>(null);
  confirmando = computed(() => this.pedidos().find(p => p.id === this.confirmandoId()));
  private alerta = viewChild<ElementRef<HTMLDialogElement>>('alerta');
  private abrirAlerta = effect(() => {
    const dialogo = this.alerta()?.nativeElement;
    if (dialogo && !dialogo.open) dialogo.showModal();
  });
  /** El pedido que pide decidir cómo se deshace su envío. */
  deshaciendoId = signal<string | null>(null);
  deshaciendo = computed(() => this.pedidos().find(p => p.id === this.deshaciendoId()));
  private alertaDeshacer = viewChild<ElementRef<HTMLDialogElement>>('alertaDeshacer');
  private abrirAlertaDeshacer = effect(() => {
    const dialogo = this.alertaDeshacer()?.nativeElement;
    if (dialogo && !dialogo.open) dialogo.showModal();
  });
  guardandoId = signal<string | null>(null);
  /** Lo último guardado, pedido y campo, para decir «Guardado ✓» en su sitio. */
  guardado = signal('');
  notaAbierta = signal(false);
  /** El cursor está en el número de seguimiento. */
  enfocado = signal(false);
  errorGuardar = signal('');

  readonly faseDe = faseDe;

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
    if (this.abiertoId() === id) this.marcarVisto(id);
    this.copiadoId.set(null);
    this.confirmandoId.set(null);
    this.deshaciendoId.set(null);
    this.guardado.set('');
    this.notaAbierta.set(false);
    this.enfocado.set(false);
    this.errorGuardar.set('');
  }

  /**
   * Abrir un pedido es verlo: deja de marcarse. Se hace en segundo plano y sin
   * avisar si falla, porque es una comodidad: lo peor que puede pasar es que
   * siga marcado hasta la próxima vez.
   */
  private async marcarVisto(id: string) {
    const p = this.pedidos().find(x => x.id === id);
    if (!p || p.visto) return;
    try {
      const nuevo = await this.ordersService.guardar({ id, visto: true });
      this.pedidos.update(lista => lista.map(x => (x.id === id ? nuevo : x)));
    } catch {
      // Sin ruido: ver el pedido no se pierde por esto.
    }
  }

  borrador(p: PedidoPanel): Borrador {
    return this.borradores()[p.id] ?? { seguimiento: p.seguimiento ?? '', nota: p.nota ?? '' };
  }

  escribir(p: PedidoPanel, campo: keyof Borrador, evento: Event) {
    const valor = (evento.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.borradores.update(b => ({ ...b, [p.id]: { ...this.borrador(p), [campo]: valor } }));
    this.guardado.set('');
  }

  cambiado(p: PedidoPanel, campo: keyof Borrador): boolean {
    return this.borrador(p)[campo] !== (p[campo] ?? '');
  }

  hayCambios(): boolean {
    return this.pedidos().some(p => this.cambiado(p, 'seguimiento') || this.cambiado(p, 'nota'));
  }

  descartarCambios() {
    this.borradores.set({});
  }

  /** Cerrar la pestaña o recargar no pasa por el router; solo lo frena esto. */
  @HostListener('window:beforeunload', ['$event'])
  avisarAlCerrar(evento: BeforeUnloadEvent) {
    if (!this.hayCambios()) return;
    evento.preventDefault();
    evento.returnValue = '';
  }

  /** Lo que se ve en el botón de la nota: que exista no puede pasar inadvertido. */
  textoNota(p: PedidoPanel): string {
    if (this.notaAbierta()) return 'Cerrar nota';
    if (this.cambiado(p, 'nota')) return 'Nota sin guardar';
    return p.nota ? 'Ver nota' : 'Añadir nota';
  }

  /** Abre también el pedido: si falta el seguimiento, al cancelar está a la vista. */
  pedirConfirmacion(p: PedidoPanel) {
    if (this.abiertoId() !== p.id) this.alternar(p.id);
    this.errorGuardar.set('');
    this.confirmandoId.set(p.id);
  }

  /** También la llama Escape. Con el correo ya saliendo, no hay nada que cancelar. */
  cancelarEnvio(evento?: Event) {
    evento?.preventDefault();
    if (!this.guardandoId()) this.confirmandoId.set(null);
  }

  pedirDeshacer(p: PedidoPanel) {
    this.errorGuardar.set('');
    this.deshaciendoId.set(p.id);
  }

  /** También la llama Escape. Con el cambio ya en marcha, no hay nada que cancelar. */
  cancelarDeshacer(evento?: Event) {
    evento?.preventDefault();
    if (!this.guardandoId()) this.deshaciendoId.set(null);
  }

  /**
   * Deshace el envío. `avisar` lo decide quien lo deshace, y sin opción por
   * defecto: un correo así no se retira, y no mandarlo deja al cliente
   * esperando un paquete que no ha salido.
   */
  async deshacer(p: PedidoPanel, avisar: boolean) {
    if (this.guardandoId()) return;
    this.guardandoId.set(p.id);
    this.guardado.set('');
    this.errorGuardar.set('');
    try {
      const nuevo = await this.ordersService.guardar(
        avisar ? { id: p.id, deshacer: true, avisar: true } : { id: p.id, deshacer: true });
      this.pedidos.update(lista => lista.map(x => (x.id === p.id ? nuevo : x)));
    } catch (e) {
      this.errorGuardar.set(e instanceof Error ? e.message : 'No se ha podido deshacer el envío.');
    } finally {
      this.guardandoId.set(null);
      this.deshaciendoId.set(null);
    }
  }

  /** Cada «Guardar» guarda lo suyo. Marcar como enviado guarda las dos cosas. */
  async guardar(p: PedidoPanel, que: keyof Borrador | 'envio') {
    if (this.guardandoId()) return;
    this.guardandoId.set(p.id);
    this.guardado.set('');
    this.errorGuardar.set('');
    const enviar = que === 'envio';
    const escrito = this.borrador(p);
    try {
      const nuevo = await this.ordersService.guardar(
        enviar ? { id: p.id, ...escrito, enviar } : { id: p.id, [que]: escrito[que] });
      this.pedidos.update(lista => lista.map(x => (x.id === p.id ? nuevo : x)));
      this.borradores.update(({ [p.id]: _, ...resto }) => {
        if (enviar) return resto;
        // Lo que se guardó ya viene del servidor; lo otro sigue a medias.
        const pendiente: Borrador = { ...escrito, [que]: nuevo[que] ?? '' };
        return { ...resto, [p.id]: pendiente };
      });
      this.guardado.set(p.id + que);
      // Enviado, el pedido se cierra: pasa a «Enviados» y ya no hay nada más que hacer.
      if (enviar) this.abiertoId.set(null);
    } catch (e) {
      this.errorGuardar.set(e instanceof Error ? e.message : 'No se ha podido guardar el pedido.');
    } finally {
      this.guardandoId.set(null);
      this.confirmandoId.set(null);
    }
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

  /** Imprimir la etiqueta es lo que pasa un pedido nuevo a «En preparación». */
  async imprimirEtiqueta(p: PedidoPanel) {
    const impresa = await this.etiqueta.imprimir(p);
    if (!impresa || faseDe(p) !== 'nuevo') return;
    this.errorGuardar.set('');
    try {
      const nuevo = await this.ordersService.guardar({ id: p.id, etiqueta: true });
      this.pedidos.update(lista => lista.map(x => (x.id === p.id ? nuevo : x)));
    } catch {
      this.errorGuardar.set('La etiqueta se puede usar, pero el pedido sigue como nuevo: no se ha podido guardar el cambio.');
    }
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
