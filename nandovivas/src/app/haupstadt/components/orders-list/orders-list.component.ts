import { Component, ElementRef, HostListener, Injector, OnInit, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';
import { LineaPedido, NotaPedido, PedidoPanel } from '../../../interfaces/order';
import { CambioPedido } from '../../services/orders-admin.service';
import { nombrePais } from '../../../shared/countries';
import { EtiquetaService } from '../../services/etiqueta.service';
import { OrdersAdminService, faseDe } from '../../services/orders-admin.service';

/** Lo que se escribe en un pedido y aún no se ha guardado. */
interface Borrador {
  seguimiento: string;
  /** La nota que se está escribiendo; se guarda al pulsar «Añadir». */
  notaNueva: string;
}

/** Igual que `MAX_NOTAS` en functions/src/pedido.ts: el servidor es quien manda,
 *  esto solo evita enseñar un campo que acabaría en error. */
export const MAX_NOTAS = 5;

@Component({
  selector: 'app-orders-list',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './orders-list.component.html',
  styleUrl: './orders-list.component.css'
})
export class OrdersListComponent implements OnInit, PantallaConCambios {
  private ordersService = inject(OrdersAdminService);
  private injector = inject(Injector);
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
  /** La nota que pide una segunda pulsación para borrarse. */
  borrandoNotaId = signal<string | null>(null);
  /** La nota desplegada: de una línea cortada a verse entera. */
  notaDesplegadaId = signal<string | null>(null);
  readonly MAX_NOTAS = MAX_NOTAS;
  /** El pedido cuyas notas se enseñan todas, y no solo la de referencia. */
  notasTodasId = signal<string | null>(null);
  /** El pedido con el campo para escribir una nota abierto. */
  campoNotaId = signal<string | null>(null);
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
    if (this.abiertoId() === id) {
      this.marcarVisto(id);
      this.llevarAlCentro(id);
    }
    this.copiadoId.set(null);
    this.confirmandoId.set(null);
    this.deshaciendoId.set(null);
    this.guardado.set('');
    this.borrandoNotaId.set(null);
    this.notaDesplegadaId.set(null);
    this.notasTodasId.set(null);
    this.campoNotaId.set(null);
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

  /**
   * Al abrir un pedido lo lleva al centro de la pantalla, para no tener que
   * bajar a buscarlo. Espera a que el detalle esté pintado: antes no tiene su
   * alto, y centraría un pedido cerrado. Si el pedido es más alto que la
   * pantalla, centrarlo cortaría la cabecera: entonces va arriba.
   */
  private llevarAlCentro(id: string) {
    afterNextRender(() => {
      const el = document.getElementById('pedido-' + id);
      if (!el) return;
      const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: sinMovimiento ? 'auto' : 'smooth',
        block: el.getBoundingClientRect().height > window.innerHeight ? 'start' : 'center',
      });
    }, { injector: this.injector });
  }

  borrador(p: PedidoPanel): Borrador {
    return this.borradores()[p.id] ?? { seguimiento: p.seguimiento ?? '', notaNueva: '' };
  }

  escribir(p: PedidoPanel, campo: keyof Borrador, evento: Event) {
    const valor = (evento.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.borradores.update(b => ({ ...b, [p.id]: { ...this.borrador(p), [campo]: valor } }));
    this.guardado.set('');
  }

  cambiado(p: PedidoPanel, campo: keyof Borrador): boolean {
    const guardado = campo === 'seguimiento' ? (p.seguimiento ?? '') : '';
    return this.borrador(p)[campo] !== guardado;
  }

  hayCambios(): boolean {
    return this.pedidos().some(p => this.cambiado(p, 'seguimiento') || this.cambiado(p, 'notaNueva'));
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

  // ── Notas ──
  // Cada operación se guarda al momento, no hay «Guardar» general: el servidor
  // devuelve el pedido tal como queda y eso es lo que se enseña.

  /** Hace una operación de notas y deja el pedido como lo devuelve el servidor. */
  private async operarNota(p: PedidoPanel, cambio: CambioPedido): Promise<boolean> {
    if (this.guardandoId()) return false;
    this.guardandoId.set(p.id);
    this.guardado.set('');
    this.errorGuardar.set('');
    this.borrandoNotaId.set(null);
    try {
      const nuevo = await this.ordersService.guardar(cambio);
      this.pedidos.update(lista => lista.map(x => (x.id === p.id ? nuevo : x)));
      return true;
    } catch (e) {
      this.errorGuardar.set(e instanceof Error ? e.message : 'No se ha podido guardar la nota.');
      return false;
    } finally {
      this.guardandoId.set(null);
    }
  }

  /** Para marcar en la fila del pedido, aunque esté plegado, que hay algo que no conviene olvidar. */
  tieneNotaImportante(p: PedidoPanel): boolean {
    return p.notas.some(n => n.importante);
  }

  /** La nota que se enseña por defecto: la última con estrella, y si no, la última. */
  notaReferencia(p: PedidoPanel): NotaPedido | undefined {
    return [...p.notas].reverse().find(n => n.importante) ?? p.notas[p.notas.length - 1];
  }

  todasAbiertas(p: PedidoPanel): boolean {
    return this.notasTodasId() === p.id;
  }

  /** Una sola nota de referencia, o todas si se ha pedido. Así abrir un pedido
   *  no lo estira por mucho que acumule. */
  notasVisibles(p: PedidoPanel): NotaPedido[] {
    if (this.todasAbiertas(p)) return p.notas;
    const referencia = this.notaReferencia(p);
    return referencia ? [referencia] : [];
  }

  alternarTodas(p: PedidoPanel) {
    this.notasTodasId.update(actual => (actual === p.id ? null : p.id));
  }

  /** Abierto a mano, o con algo escrito sin añadir: no se esconde un texto a medias. */
  campoNotaAbierto(p: PedidoPanel): boolean {
    return this.campoNotaId() === p.id || this.cambiado(p, 'notaNueva');
  }

  abrirCampoNota(p: PedidoPanel) {
    this.campoNotaId.set(p.id);
    afterNextRender(() => document.getElementById('nota-nueva-' + p.id)?.focus(), { injector: this.injector });
  }

  async anadirNota(p: PedidoPanel) {
    const texto = this.borrador(p).notaNueva.trim();
    if (!texto || p.notas.length >= MAX_NOTAS) return;
    if (!(await this.operarNota(p, { id: p.id, notaNueva: texto }))) return;
    // Solo se vacía lo de la nota: el seguimiento a medias sigue a medias.
    this.borradores.update(b => ({ ...b, [p.id]: { ...this.borrador(p), notaNueva: '' } }));
    this.campoNotaId.set(null);
    this.guardado.set(p.id + 'nota');
  }

  alternarEstrella(p: PedidoPanel, n: NotaPedido) {
    return this.operarNota(p, { id: p.id, notaEstrella: { id: n.id, importante: !n.importante } });
  }

  /** La cruz pide dos pulsaciones: la primera pregunta, la segunda borra. */
  borrarNota(p: PedidoPanel, n: NotaPedido) {
    if (this.borrandoNotaId() !== n.id) {
      this.borrandoNotaId.set(n.id);
      return;
    }
    return this.operarNota(p, { id: p.id, notaBorrar: n.id });
  }

  desplegarNota(n: NotaPedido) {
    this.notaDesplegadaId.update(actual => (actual === n.id ? null : n.id));
  }

  /** «23/12/26 12:00», o «sin fecha» en la nota heredada. */
  fechaNota(n: NotaPedido): string {
    if (!n.fecha) return 'sin fecha';
    const f = new Date(n.fecha);
    // Por separado: `toLocaleString` junta fecha y hora con una coma.
    return f.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' })
      + ' ' + f.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  /** De `nando@example.com`, «nando»: cabe en la línea y se entiende igual. */
  autorNota(n: NotaPedido): string {
    return n.autor.split('@')[0];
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

  /** Guarda el seguimiento. Marcar como enviado lo guarda también y avisa al cliente. */
  async guardar(p: PedidoPanel, que: 'seguimiento' | 'envio') {
    if (this.guardandoId()) return;
    this.guardandoId.set(p.id);
    this.guardado.set('');
    this.errorGuardar.set('');
    const enviar = que === 'envio';
    const escrito = this.borrador(p);
    try {
      const nuevo = await this.ordersService.guardar(
        enviar ? { id: p.id, seguimiento: escrito.seguimiento, enviar } : { id: p.id, seguimiento: escrito.seguimiento });
      this.pedidos.update(lista => lista.map(x => (x.id === p.id ? nuevo : x)));
      this.borradores.update(({ [p.id]: _, ...resto }) => {
        if (enviar) return resto;
        // Lo que se guardó ya viene del servidor; lo otro sigue a medias.
        const pendiente: Borrador = { ...escrito, seguimiento: nuevo.seguimiento ?? '' };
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
