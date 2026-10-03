import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { Pedido } from '../../interfaces/order';
import { CartService } from '../../services/cart.service';
import { environment } from '../../../environments/environment';

/**
 * Página del pedido confirmado.
 *
 * Tiene URL propia —`/order/<id>`— y no vive dentro del checkout por un motivo
 * concreto: cuando el banco pide 3D Secure, el cliente sale a la web del banco
 * y vuelve por `return_url`. En ese viaje el componente del checkout se
 * reconstruye desde cero, así que un acuse guardado en su memoria se perdería
 * justo en el caso en que más falta hace.
 *
 * El identificador de la URL es el de Firestore, no el número de pedido. El
 * número es correlativo y se adivina restando; el de Firestore son veinte
 * caracteres aleatorios. En pantalla se enseña el número, en la URL va el otro.
 */
@Component({
  selector: 'app-order-confirmation',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './order-confirmation.component.html',
  styleUrls: ['./order-confirmation.component.css'],
})
export class OrderConfirmationComponent implements OnInit, OnDestroy {
  private route        = inject(ActivatedRoute);
  private titleService = inject(Title);
  private cartService  = inject(CartService);

  private readonly CLAVE_BORRADOR = 'nv_checkout';

  /** Cuántas veces se vuelve a preguntar mientras el pedido siga pendiente, y
   *  cada cuánto. El aviso de Stripe suele tardar un par de segundos, pero si
   *  su servidor va lento no queremos dejar al cliente con cara de duda. */
  private readonly ESPERAS_MAXIMAS = 10;
  private readonly MS_ENTRE_ESPERAS = 2000;

  pedido    = signal<Pedido | null>(null);
  cargando  = signal(true);
  error     = signal<string | null>(null);
  /** Pagó, pero el servidor todavía no lo ha confirmado. */
  esperando = signal(false);

  private intentos = 0;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private vivo = true;

  /** La calle y el piso van en la misma linea cuando hay piso.
   *  Vive aqui y no en la plantilla porque un `@if` en linea dentro de una
   *  interpolacion produce `}}}` y el analizador de Angular cierra el bloque
   *  antes de tiempo: el error sale varias lineas mas abajo y despista. */
  calle = computed(() => {
    const d = this.pedido()?.direccion;
    return d ? [d.linea1, d.linea2].filter(Boolean).join(', ') : '';
  });

  /** Mismo motivo: "Standard — 3-5 working days", con el guion solo si hay plazo. */
  metodoEnvio = computed(() => {
    const e = this.pedido()?.envio;
    return e ? [e.servicioNombre, e.plazo].filter(Boolean).join(' — ') : '';
  });

  /** Conserva el filtro de categoria al volver a la tienda, igual que hacen
   *  la ficha de producto y el carrito. */
  backQueryParams = computed(() => {
    const guardado = sessionStorage.getItem('shopFilter');
    return guardado ? { category: guardado } : {};
  });

  confirmado = computed(() => {
    const p = this.pedido();
    return !!p && p.estado !== 'pendiente';
  });

  ngOnInit(): void {
    this.titleService.setTitle('Order confirmed — Nando Vivas');
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    if (!id) {
      this.error.set('We could not find that order.');
      this.cargando.set(false);
      return;
    }
    this.consultar(id);
  }

  ngOnDestroy(): void {
    // Sin esto, el reintento seguiría disparándose después de salir de la página.
    this.vivo = false;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.titleService.setTitle('Nando Vivas');
  }

  private async consultar(id: string): Promise<void> {
    let respuesta: Response;
    try {
      respuesta = await fetch(`${environment.getOrderUrl}?id=${encodeURIComponent(id)}`);
    } catch {
      this.error.set('We could not reach the server. Please check your connection.');
      this.cargando.set(false);
      return;
    }
    if (!this.vivo) return;

    if (respuesta.status === 404) {
      this.error.set('We could not find that order.');
      this.cargando.set(false);
      return;
    }
    if (!respuesta.ok) {
      this.error.set('We could not load your order right now.');
      this.cargando.set(false);
      return;
    }

    const pedido = (await respuesta.json()) as Pedido;
    if (!this.vivo) return;

    this.pedido.set(pedido);
    this.cargando.set(false);

    if (pedido.estado === 'pendiente') {
      // El cobro puede haber salido bien y que el aviso de Stripe aún no haya
      // llegado. Se vuelve a preguntar en vez de dar el pedido por fallido.
      this.esperando.set(true);
      if (this.intentos < this.ESPERAS_MAXIMAS) {
        this.intentos++;
        this.temporizador = setTimeout(() => this.consultar(id), this.MS_ENTRE_ESPERAS);
      }
      return;
    }

    this.esperando.set(false);
    this.limpiarSiEsEstaCompra(id);
  }

  /**
   * Vacía el carrito y el borrador, pero solo si pertenecen a ESTE pedido.
   *
   * La limpieza vive aquí y no en el checkout porque esta página es el único
   * sitio por el que se pasa en los dos caminos: el normal y el de vuelta del
   * 3D Secure. Por el segundo, el checkout ya no ejecuta nada.
   *
   * La comparación con el borrador no es un detalle menor: sin ella, abrir el
   * enlace de un pedido de hace un mes le vaciaría al cliente el carrito que
   * tuviera en ese momento.
   */
  private limpiarSiEsEstaCompra(id: string): void {
    try {
      const crudo = localStorage.getItem(this.CLAVE_BORRADOR);
      if (!crudo) return;
      const borrador = JSON.parse(crudo);
      if (borrador?.pedidoId !== id) return;
      this.cartService.clear();
      localStorage.removeItem(this.CLAVE_BORRADOR);
    } catch {
      // Sin almacenamiento no hay nada que limpiar y tampoco nada que romper.
    }
  }

  /** Los importes viajan en céntimos enteros para no arrastrar decimales. */
  euros(centimos: number): string {
    return (centimos / 100).toFixed(2);
  }

  lineaVariante(linea: { size: string; color: string }): string {
    return [linea.color, linea.size].filter(Boolean).join(' · ');
  }
}
