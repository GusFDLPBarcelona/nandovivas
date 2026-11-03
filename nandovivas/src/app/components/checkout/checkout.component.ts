import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatBottomSheet, MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { LegalSheetComponent } from '../legal-sheet/legal-sheet.component';
import { Title } from '@angular/platform-browser';
import { debounceTime, map, take } from 'rxjs';
import { CartService } from '../../services/cart.service';
import { CartItem } from '../../interfaces/product';
import { ShippingService } from '../../services/shipping.service';
import { PaymentService } from '../../services/payment.service';
import { StripeElements, StripePaymentElement } from '@stripe/stripe-js';
import { ServicioEnvio, ZonaEnvio } from '../../interfaces/shipping';
import { nombrePais, paisesOrdenados } from '../../shared/countries';

/** Las tres secciones del checkout, en orden. */
type Paso = 'contacto' | 'envio' | 'pago';

/**
 * Checkout.
 *
 * Las opciones de envío se resuelven aquí, en el navegador, leyendo las tarifas
 * de Firestore: así aparecen en cuanto el cliente elige país, sin ir y volver
 * del servidor a cada tecla.
 *
 * Pero ese precio es SOLO PARA MOSTRAR. Cuando llega el momento de cobrar, el
 * servidor recalcula productos, stock y envío por su cuenta. Aunque alguien
 * manipulase estos números en pantalla, el importe cobrado sería el correcto.
 *
 * El formulario es reactivo, como el resto de los del proyecto. Los cálculos
 * que dependen de lo escrito —zona, opciones, totales, avisos— se derivan de
 * `valores`, que convierte los cambios del formulario en un signal.
 */
@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, MatBottomSheetModule],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css'],
})
export class CheckoutComponent implements OnInit {
  readonly cartService = inject(CartService);
  private shippingService = inject(ShippingService);
  private paymentService = inject(PaymentService);
  private titleService = inject(Title);
  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private bottomSheet = inject(MatBottomSheet);

  readonly paises = paisesOrdenados('en');

  zonas = signal<ZonaEnvio[]>([]);
  cargandoTarifas = signal(true);

  /**
   * El envío no lleva `Validators.required` a propósito: cuando la zona tiene
   * una sola opción se aplica sola y el control se queda vacío, así que el
   * control por sí mismo no puede decidir si falta algo. Esa condición se
   * comprueba contra `servicio()`, que sí conoce ese caso.
   */
  form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    email: ['', [Validators.required, Validators.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)]],
    pais: ['', Validators.required],
    codigoPostal: ['', Validators.required],
    direccion: ['', Validators.required],
    direccion2: [''],
    ciudad: ['', Validators.required],
    // Opcional, pero si se escribe debe poder marcarse: cifras, espacios, +,
    // guiones y paréntesis, y nada más. No se bloquean las teclas, porque eso
    // rompería el pegado y el autorrelleno del navegador.
    telefono: ['', Validators.pattern(/^[0-9+()\s.-]*$/)],
    servicioEnvio: [''],
  });

  /**
   * «Recordar mis datos en este dispositivo».
   *
   * Va fuera del formulario y con su propia clave, no dentro del borrador. Si
   * viviera dentro, al desmarcarla se borraría junto con todo lo demás y al
   * recargar volvería a aparecer marcada — exactamente lo contrario de lo que
   * el cliente acaba de pedir.
   *
   * DESMARCADA por defecto, y esto no es una preferencia de diseño.
   *
   * Guardar el nombre, el correo, la dirección y el teléfono en el navegador
   * del cliente exige su consentimiento, y el consentimiento tiene que ser una
   * acción afirmativa suya: una casilla que ya viene marcada no lo es. Antes
   * arrancaba en `true` y solo se apagaba si el cliente decía expresamente que
   * no, que es exactamente al revés de como debe ser.
   *
   * Coste asumido: casi nadie la marcará, y la comodidad de no reescribir la
   * dirección la disfrutará mucha menos gente. Es el precio correcto.
   */
  recordarDatos = signal(false);
  private readonly CLAVE_RECORDAR = 'nv_checkout_recordar';

  /**
   * Los valores del formulario, como signal.
   *
   * Es el puente entre el formulario reactivo y los `computed` de abajo: sin
   * esto habría que suscribirse a mano y ir copiando cada campo. Se usa
   * `getRawValue()` en cada emisión para que el tipo sea siempre el completo y
   * no el parcial que emite `valueChanges`.
   */
  private valores = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  pais = computed(() => this.valores().pais);
  codigoPostal = computed(() => this.valores().codigoPostal);
  // Solo los usa la plantilla, para decidir si enseña la pista del campo.
  email = computed(() => this.valores().email);
  telefono = computed(() => this.valores().telefono);

  /** Zona que corresponde al destino escrito, o null si aún no hay país. */
  zona = computed<ZonaEnvio | null>(() => {
    const pais = this.pais();
    if (!pais || !this.zonas().length) return null;
    return this.shippingService.resolverZona(this.zonas(), pais, this.codigoPostal());
  });

  opciones = computed<ServicioEnvio[]>(() => this.zona()?.servicios ?? []);

  subtotal = computed(() => this.cartService.total());

  /** El umbral se compara con el importe de los productos, sin contar el envío. */
  envioGratis = computed(() => {
    const umbral = this.zona()?.gratisDesde;
    return umbral != null && this.subtotal() >= umbral;
  });

  /** La única opción de la zona, cuando no hay más que una. */
  opcionUnica = computed<ServicioEnvio | null>(() => {
    const opciones = this.opciones();
    return opciones.length === 1 ? opciones[0] : null;
  });

  /**
   * El envío que se va a cobrar, o null mientras el cliente no haya elegido.
   *
   * Antes aquí había un `?? opciones[0]`: si nadie elegía, se cogía la primera.
   * Eso hacía que el cliente viera una opción marcada que él no había tocado y
   * la diera por suya. En España la primera es un punto de recogida, así que
   * podía acabar pagando y descubriendo días después que tenía que ir a buscar
   * el paquete a una taquilla.
   *
   * La excepción es cuando la zona tiene una sola opción: ahí no hay nada que
   * elegir y obligar a un clic sería fricción sin contrapartida.
   */
  servicio = computed<ServicioEnvio | null>(() => {
    const unica = this.opcionUnica();
    if (unica) return unica;
    return this.opciones().find(o => o.id === this.valores().servicioEnvio) ?? null;
  });

  costeEnvio = computed(() => {
    if (this.envioGratis()) return 0;
    return this.servicio()?.precio ?? 0;
  });

  total = computed(() => this.subtotal() + this.costeEnvio());

  /** Cuánto falta para que el envío salga gratis, si la zona tiene umbral. */
  faltaParaGratis = computed<number | null>(() => {
    const umbral = this.zona()?.gratisDesde;
    if (umbral == null || this.subtotal() >= umbral) return null;
    return umbral - this.subtotal();
  });

  destinoSinEnvio = computed(() => !!this.pais() && !this.cargandoTarifas() && !this.opciones().length);

  /**
   * Se lee `valores()` aunque no se use su resultado: es lo que hace que este
   * cálculo se repita cuando el cliente escribe. `form.valid` por sí solo no es
   * reactivo y dejaría el botón mirando a un estado viejo.
   */
  datosCompletos = computed(() => {
    this.valores();
    return this.form.valid && !!this.servicio();
  });

  // ── Las tres secciones ──────────────────────────────────────────────────
  //
  // El checkout se organiza como un acordeón: una sección abierta cada vez, y
  // las cumplidas plegadas mostrando el dato del cliente en lugar de un título
  // vacío. Así se leen como información y no como un menú que invita a
  // explorar, y el avance se percibe bajando, que es como se entiende un
  // proceso.

  paso = signal<Paso>('contacto');

  readonly SECCIONES: { id: Paso; nombre: string }[] = [
    { id: 'contacto', nombre: 'Contact' },
    { id: 'envio', nombre: 'Ship to' },
    { id: 'pago', nombre: 'Payment' },
  ];

  /** Nombre y email: lo que hace falta para mandarle el recibo. */
  contactoCompleto = computed(() => {
    this.valores();
    return this.form.controls.nombre.valid && this.form.controls.email.valid;
  });

  /** La dirección completa más el envío elegido. */
  envioCompleto = computed(() => {
    this.valores();
    return this.form.valid && !!this.servicio();
  });

  /** Se puede volver a una sección cumplida, pero no saltar adelante: una
   *  sección posterior pediría datos que todavía no existen. */
  pasoDisponible(id: Paso): boolean {
    if (id === 'contacto') return true;
    if (id === 'envio') return this.contactoCompleto();
    return this.envioCompleto();
  }

  irAPaso(id: Paso): void {
    if (!this.pasoDisponible(id)) return;
    this.paso.set(id);
    this.intentoContinuar.set(false);
    if (id === 'pago') this.prepararCobro();
    this.subirAlAcordeon();
  }

  /**
   * Lleva la vista al principio del acordeon al abrir un paso.
   *
   * Sin esto el scroll se queda donde estaba, y como la seccion del envio es
   * larga --campos, metodos y la etiqueta-- al pulsar continuar estas muy
   * abajo: el paso siguiente se despliega desde ahi y las secciones ya
   * completadas quedan por encima de la pantalla. Justo cuando mas falta
   * hacen, porque son las que llevan los datos del cliente y su boton de
   * editar, y son la unica defensa contra un autorrellenado que haya metido
   * una ciudad que no toca.
   *
   * El hueco que deja la barra fija lo resuelve `scroll-margin-top` en el CSS,
   * no un calculo aqui: asi el numero vive junto a la barra que lo causa.
   */
  private subirAlAcordeon(): void {
    // Doble requestAnimationFrame y no queueMicrotask: al cambiar de paso la
    // seccion anterior se pliega --el envio pierde unos 700px de alto-- y la
    // nueva se despliega. Un microtask se ejecuta ANTES de que el navegador
    // haya recalculado nada, asi que el desplazamiento se calculaba contra una
    // pagina que ya no existia y aterrizaba a media etiqueta.
    //
    // El primer fotograma deja que Angular aplique los cambios; el segundo,
    // que el navegador los mida. Es el mismo patron que arreglo el carrusel.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        // 'auto' y no 'smooth': el desplazamiento suave tarda unas cuatro
        // decimas, y en ese rato el iframe de Stripe termina de cargar y le
        // cambia la altura a la pagina. El navegador acababa el viaje en el
        // punto que calculo al empezar, que para entonces ya no era el bueno.
        // Al titulo y no a la primera seccion: asi el margen reservado solo
        // tiene que despejar la barra fija, sin tener que adivinar ademas lo
        // que mide el titulo. Si cambia su tamano, esto sigue funcionando.
        document.querySelector('.page-title')
          ?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    });
  }

  // ── El cobro ────────────────────────────────────────────────────────────
  //
  // El permiso para cobrar se pide al ENTRAR en la sección del pago, no al
  // pulsar el botón: así, cuando el cliente tenga la tarjeta delante, el
  // formulario ya está montado y no hay una espera justo en el peor momento.
  //
  // Lo que llega es un `clientSecret`: el permiso para confirmar ese cobro
  // concreto y ningún otro. Los importes que lo acompañan son solo para
  // mostrar — el dinero que se cobra lo fijó el servidor leyendo Firestore.

  preparandoCobro = signal(false);
  clientSecret = signal('');
  private elements?: StripeElements;
  private elementoPago?: StripePaymentElement;
  /** Identificador del pedido ya creado. Se reenvía en cada intento para que
   *  volver atrás y corregir no genere pedidos nuevos. */
  pedidoId = signal('');
  numeroPedido = signal('');

  private async prepararCobro(): Promise<void> {
    if (this.preparandoCobro()) return;

    this.preparandoCobro.set(true);
    this.errorPedido.set('');
    this.productoConProblema.set('');

    const v = this.valores();
    try {
      const respuesta = await this.paymentService.prepararCobro({
        items: this.paymentService.itemsParaCobro(this.cartService.cart()),
        country: v.pais,
        postalCode: v.codigoPostal.trim(),
        shippingServiceId: this.servicio()?.id ?? '',
        customer: { name: v.nombre.trim(), email: v.email.trim(), phone: v.telefono.trim() },
        address: { line1: v.direccion.trim(), line2: v.direccion2.trim(), city: v.ciudad.trim() },
        orderId: this.pedidoId() || undefined,
      });

      this.clientSecret.set(respuesta.clientSecret);
      this.pedidoId.set(respuesta.orderId);
      this.numeroPedido.set(respuesta.numero);
      await this.montarFormularioTarjeta(respuesta.clientSecret);
      // Se guarda aquí mismo y no se espera a que el cliente toque un campo:
      // el borrador solo se graba al cambiar el formulario, y entre recibir el
      // pedido y recargar la página puede no haber ningún cambio. Sin esta
      // línea, el identificador no llegaría a guardarse nunca.
      this.guardarBorrador();
    } catch (error: any) {
      this.errorPedido.set(error?.message ?? 'Something went wrong. Please try again.');
      if (error?.productId) this.productoConProblema.set(error.productId);
      this.clientSecret.set('');
    } finally {
      this.preparandoCobro.set(false);
    }
  }

  /**
   * Monta el formulario de tarjeta de Stripe dentro de nuestro hueco.
   *
   * Lo que aparece ahí no lo dibujamos nosotros: es un iframe servido desde el
   * dominio de Stripe. Esa frontera entre dominios es lo que impide que nuestro
   * JavaScript lea el número de tarjeta aunque quisiera, y por eso la tienda no
   * asume el nivel de cumplimiento más pesado. Solo le pasamos el aspecto.
   *
   * Qué métodos de pago salen —tarjeta, Apple Pay, Google Pay, y los que
   * correspondan al país— lo decide Stripe según el dispositivo y el importe.
   * No hay que programarlos uno a uno.
   */
  private async montarFormularioTarjeta(clientSecret: string): Promise<void> {
    const stripe = await this.paymentService.cargarStripe();
    if (!stripe) {
      this.errorPedido.set('We couldn\'t load the payment form. Please try again.');
      return;
    }

    // Si ya había uno montado, se desmonta: entrar y salir del paso del pago
    // dejaría formularios apilados, cada uno con su propio permiso de cobro.
    this.elementoPago?.destroy();

    this.elements = stripe.elements({
      clientSecret,
      appearance: this.paymentService.apariencia(),
    });

    this.elementoPago = this.elements.create('payment', {
      layout: 'tabs',
      // La dirección ya la pedimos nosotros y se la mandamos al servidor; que
      // Stripe la vuelva a pedir sería preguntar dos veces lo mismo.
      fields: { billingDetails: { address: 'never', name: 'never', email: 'never' } },
    });

    // El montaje espera un turno porque el hueco acaba de aparecer en pantalla
    // y Angular todavía no lo ha pintado.
    queueMicrotask(() => {
      const hueco = document.getElementById('hueco-tarjeta');
      if (hueco) this.elementoPago?.mount(hueco);
    });
  }

  /**
   * La dirección con la forma que tendrá en la etiqueta del paquete.
   *
   * Existe porque es donde la gente detecta sus propios errores. Los mismos
   * datos repartidos en campos de formulario se leen como algo ya revisado;
   * puestos en el orden en que los lee un cartero —calle, código postal y
   * ciudad juntos, país en mayúsculas— salta a la vista el número de portal que
   * falta o el código que no corresponde.
   *
   * No valida nada ni puede equivocarse, funciona en los doscientos países y no
   * depende de ningún servicio externo. Por eso se eligió frente a comprobar
   * formatos de código postal país por país.
   */
  etiquetaEnvio = computed<string[]>(() => {
    const v = this.valores();
    return [
      v.nombre.trim(),
      // El piso se une a la calle en vez de ocupar un renglón propio. Suelto
      // queda un "3" que nadie sabe interpretar, y ponerle un prefijo obligaría
      // a adivinar: el campo admite piso, puerta o planta, así que "Floor" o
      // "Apt" serían falsos la mitad de las veces.
      [v.direccion.trim(), v.direccion2.trim()].filter(Boolean).join(', '),
      [v.codigoPostal.trim(), v.ciudad.trim()].filter(Boolean).join(' '),
      v.pais ? this.nombreDelPais(v.pais).toUpperCase() : '',
      // Con la misma palabra que el campo del formulario, no con la abreviatura
      // "Tel": un número suelto parece un dato recogido porque sí, y nombrarlo
      // explica por qué está ahí. Además el cliente lo reconoce como lo que
      // acaba de escribir.
      v.telefono.trim() ? `Phone ${v.telefono.trim()}` : '',
    ].filter(Boolean);
  });

  /** Lo que enseña cada cabecera cuando está plegada. El pago no resume nada:
   *  no hay ningún dato suyo que mostrar antes de haberlo hecho. */
  resumenSeccion(id: Paso): string {
    if (id === 'contacto') return this.resumenContacto();
    if (id === 'envio') return this.resumenDireccion();
    return '';
  }

  /** Lo que enseña la cabecera de contacto cuando está plegada. */
  resumenContacto = computed(() => {
    const v = this.valores();
    return [v.nombre.trim(), v.email.trim()].filter(Boolean).join(' · ');
  });

  /** Y la de la dirección: como se leería en la etiqueta, más el envío. */
  resumenDireccion = computed(() => {
    const v = this.valores();
    if (!v.direccion.trim()) return '';
    const destino = [
      v.direccion.trim(),
      [v.codigoPostal.trim(), v.ciudad.trim()].filter(Boolean).join(' '),
      v.pais ? this.nombreDelPais(v.pais) : '',
    ].filter(Boolean).join(', ');
    const envio = this.servicio()?.nombre;
    return envio ? `${destino} · ${envio}` : destino;
  });

  intentoContinuar = signal(false);

  // ── Aviso de por qué no se puede continuar ──────────────────────────────
  //
  // Un solo sitio para todos los motivos, y encima del botón: debajo queda
  // donde ya nadie mira después de pulsar, y en pantallas bajas ni siquiera se
  // ve sin bajar. Y no desaparece solo — si el mensaje pide una acción, tiene
  // que seguir ahí cuando el cliente decida hacerla.

  /** Mensaje que devuelve el servidor al preparar el cobro. Lo rellenará el
   *  paso del pago; hasta entonces está siempre vacío. */
  errorPedido = signal('');

  /** Producto que el servidor señala como problemático (llega en el 409 de
   *  stock). Sirve para resaltar su línea en el resumen: apuntar al producto
   *  vale más que describirlo con palabras. */
  productoConProblema = signal('');

  /**
   * Lo que se muestra en la caja. El error del servidor manda sobre el de
   * validación: si el servidor ha dicho algo concreto, es más útil que un
   * genérico "revisa los campos".
   */
  avisoContinuar = computed(() => {
    if (this.errorPedido()) return this.errorPedido();

    // Se mira `form.invalid` y no `datosCompletos()`, que además exige envío
    // elegido. Si se mirara el segundo, al completar todos los campos sin haber
    // elegido envío esta caja seguiría diciendo "completa los campos marcados"
    // sin que quedara ninguno marcado. El envío tiene su propio aviso, justo
    // debajo de sus opciones, que es donde hay que mirar para resolverlo.
    this.valores(); // para recalcular al escribir: `form.invalid` no es reactivo
    if (!this.intentoContinuar()) return '';

    // Cada sección habla de lo suyo. En la del envío no se repite el aviso de
    // elegir método: ese ya sale junto a las opciones, que es donde se resuelve.
    if (this.paso() === 'contacto' && !this.contactoCompleto()) {
      return 'Please complete the highlighted fields above.';
    }
    if (this.paso() === 'envio' && this.form.invalid) {
      return 'Please complete the highlighted fields above.';
    }
    return '';
  });

  /** Al cambiar cualquier cosa del pedido, el error del servidor caduca: se
   *  refería a un carrito o un destino que ya no son los de ahora. */
  private olvidarErrorDelServidor(): void {
    if (this.errorPedido()) this.errorPedido.set('');
    if (this.productoConProblema()) this.productoConProblema.set('');
  }

  /**
   * Validación.
   *
   * Un error solo se muestra cuando el campo ya se ha visitado, o cuando se
   * intenta continuar: avisar de que algo falta antes de que a nadie le haya
   * dado tiempo a escribirlo resulta hostil. De marcar los campos como
   * visitados se encarga el propio formulario reactivo al salir de ellos.
   */
  error(campo: string): string {
    // El envío no es un campo con foco, así que nunca se "visita": su aviso
    // solo aparece al intentar continuar. Se calla cuando falta el país o
    // cuando no hay envíos al destino, porque de eso ya avisa el propio bloque
    // y dos mensajes para lo mismo confunden.
    if (campo === 'servicioEnvio') {
      if (!this.intentoContinuar()) return '';
      if (!this.pais() || this.cargandoTarifas() || this.destinoSinEnvio()) return '';
      return this.servicio() ? '' : 'Please choose a shipping method.';
    }

    const control = this.form.get(campo);
    if (!control || !control.errors) return '';
    if (!control.touched && !this.intentoContinuar()) return '';

    switch (campo) {
      case 'nombre':       return 'Please enter your name.';
      case 'email':        return control.hasError('required')
                                  ? 'Please enter your email.'
                                  : 'This email address doesn\'t look right.';
      case 'direccion':    return 'Please enter your address.';
      case 'ciudad':       return 'Please enter your city.';
      case 'codigoPostal': return 'Please enter your postal code.';
      case 'pais':         return 'Please select your country.';
      case 'telefono':     return 'Phone numbers can only contain digits, spaces and + ( ) -';
      default:             return '';
    }
  }

  /**
   * El botón de cada sección. No se deshabilita nunca: un botón apagado sin
   * decir por qué frustra. Al pulsarlo con algo incompleto se revelan los
   * errores y la vista salta al primero.
   */
  continuar(): void {
    this.intentoContinuar.set(true);

    if (this.paso() === 'contacto') {
      if (!this.contactoCompleto()) return this.irAlPrimerError();
      this.irAPaso('envio');
      return;
    }

    if (this.paso() === 'envio') {
      if (!this.envioCompleto()) return this.irAlPrimerError();
      this.irAPaso('pago');
      return;
    }

    if (this.paso() === 'pago') this.confirmarPago();
  }

  /**
   * Confirma el cobro.
   *
   * El número de tarjeta nunca llega aquí: viaja desde el iframe de Stripe
   * directamente a sus servidores. Lo que hacemos nosotros es dar la orden y
   * recoger el resultado.
   *
   * `redirect: 'if_required'` evita salir de la página cuando no hace falta.
   * Con tarjetas que piden 3D Secure, el banco necesita su propia pantalla y
   * ahí sí hay salto: por eso se le da una dirección de vuelta.
   */
  confirmando = signal(false);
  private router = inject(Router);

  private async confirmarPago(): Promise<void> {
    if (!this.elements || this.confirmando()) return;

    const stripe = await this.paymentService.cargarStripe();
    if (!stripe) {
      this.errorPedido.set('We couldn\'t reach the payment service. Please try again.');
      return;
    }

    this.confirmando.set(true);
    this.errorPedido.set('');

    const v = this.valores();
    let error, paymentIntent;

    try {
      ({ error, paymentIntent } = await stripe.confirmPayment({
        elements: this.elements,
        confirmParams: {
          // Vuelta del 3D Secure. Se aterriza en la pagina del pedido y no
          // aqui: el checkout se reconstruye desde cero en ese viaje, asi que
          // un acuse guardado en su memoria se habria perdido.
          return_url: `${location.origin}/order/${this.pedidoId()}`,
          // Obligatorio porque al crear el formulario le dijimos que no pidiera
          // estos datos. Quien renuncia a que Stripe los recoja tiene que
          // dárselos al confirmar, o no sabe a nombre de quién cobra.
          payment_method_data: {
            billing_details: {
              name: v.nombre.trim(),
              email: v.email.trim(),
              phone: v.telefono.trim() || undefined,
              address: {
                line1: v.direccion.trim(),
                line2: v.direccion2.trim() || undefined,
                city: v.ciudad.trim(),
                postal_code: v.codigoPostal.trim(),
                country: v.pais,
                // El formulario no pide provincia, pero Stripe exige el objeto
                // completo cuando se renuncia a que lo recoja él. Va vacío.
                // Para la entrega no se echa en falta: en los países que usan
                // provincia, el código postal ya la determina.
                state: '',
              },
            },
          },
        },
        redirect: 'if_required',
      }));
    } catch (fallo: any) {
      // Un error de integración llega como excepción, no como respuesta. Sin
      // este try el botón se quedaba bloqueado en "Processing…" para siempre.
      this.errorPedido.set(fallo?.message ?? 'The payment could not be completed.');
      this.confirmando.set(false);
      return;
    }

    if (error) {
      // Stripe redacta estos mensajes para el cliente y en su idioma: tarjeta
      // rechazada, fondos insuficientes, datos incompletos. Escribir los
      // nuestros sería decirlo peor y en un idioma solo.
      this.errorPedido.set(error.message ?? 'The payment could not be completed.');
      this.confirmando.set(false);
      return;
    }

    if (paymentIntent?.status === 'succeeded') {
      // Lo que de verdad confirma el pedido y descuenta el stock es el aviso
      // que Stripe manda al servidor, no esto: el navegador puede cerrarse
      // justo ahora.
      //
      // El carrito y el borrador NO se vacían aquí sino en la página del
      // pedido. Es el único sitio por el que se pasa también al volver del
      // 3D Secure, camino en el que esta función ni llega a ejecutarse.
      this.router.navigate(['/order', this.pedidoId()]);
    } else {
      // Queda algo pendiente —un banco procesando, por ejemplo—. No se vacía
      // nada todavía.
      this.errorPedido.set('Your payment is being processed. We\'ll email you as soon as it clears.');
    }

    this.confirmando.set(false);
  }

  /** Lleva la vista al primer problema. El orden del documento decide: si falta
   *  un campo va al campo, y si el único problema es el envío o lo ha dicho el
   *  servidor, va al aviso. */
  private irAlPrimerError(): void {
    queueMicrotask(() => {
      document.querySelector('.campo-error, .nota-envio.sin-envio, .aviso-continuar')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  ngOnInit(): void {
    this.titleService.setTitle('Checkout — Nando Vivas');

    // El borrador se recupera ANTES de suscribirse a los cambios de destino, y
    // el orden importa: al restaurarlo se disparan los `valueChanges`, y si las
    // suscripciones ya estuvieran puestas se lanzaría una consulta de ciudad
    // por un dato que ya tenemos.
    this.recuperarBorrador();

    this.shippingService.getSettings().pipe(take(1)).subscribe(ajustes => {
      this.zonas.set(ajustes?.zonas ?? []);
      this.cargandoTarifas.set(false);
    });

    // El país y el código postal determinan la zona, y con ella las opciones de
    // envío y la búsqueda de la ciudad.
    this.form.controls.pais.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // La ciudad pertenece a un país. Si cambia el país, lo que hubiera
        // escrito deja de valer — lo hubiera puesto el cliente o el
        // autorrelleno — así que se vacía y se deja que la consulta la ponga de
        // nuevo. Preguntar "did you mean Berlin?" teniendo Barcelona escrita y
        // Alemania elegida no es prudencia, es no haber mirado el país.
        this.form.controls.ciudad.setValue('');
        this.ciudadAutorrellenada.set(false);
        this.ciudadSugerida.set('');
        this.alCambiarDestino();
      });

    this.form.controls.codigoPostal.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.alCambiarDestino());

    // Medio segundo de calma antes de guardar: escribir una dirección son
    // decenas de pulsaciones y no hace falta guardar en cada una.
    this.form.valueChanges
      .pipe(debounceTime(500), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.guardarBorrador());

    // Este sí sin esperar: un error del servidor que ya no corresponde a lo que
    // hay en pantalla confunde más que ayuda.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.olvidarErrorDelServidor());
  }

  // ── Borrador del formulario ─────────────────────────────────────────────
  //
  // Resuelve dos cosas a la vez.
  //
  // La primera es un fallo: al recargar, el navegador rellena los campos por su
  // cuenta y sin disparar ningún evento, así que se veían llenos mientras el
  // formulario los tenía vacíos. No aparecían las opciones de envío y el
  // cliente no tenía forma de arreglarlo — volver a elegir su mismo país no
  // sirve, porque un desplegable solo avisa cuando su valor cambia de verdad.
  // Guardando nosotros, lo que se ve y lo que sabe el componente salen del
  // mismo sitio y no pueden discrepar.
  //
  // La segunda es lo que espera cualquiera que haya comprado por internet: que
  // al volver más tarde siga estando lo que había escrito. Va en `localStorage`
  // y con el mismo prefijo que el carrito (`nv_`), porque el carrito ya se
  // guarda igual: no tendría sentido que los productos sobrevivieran a cerrar
  // la pestaña y la dirección no.
  //
  // Nada de la tarjeta pasa por aquí — eso vive dentro del iframe de Stripe,
  // fuera del alcance de este código.

  private readonly CLAVE_BORRADOR = 'nv_checkout';

  /**
   * La casilla. Desmarcarla no solo deja de guardar: **borra en ese momento** lo
   * que ya estuviera guardado. Si solo dejara de guardar, el cliente creería
   * haberse llevado sus datos y seguirían ahí.
   */
  alCambiarRecordar(recordar: boolean): void {
    this.recordarDatos.set(recordar);
    try {
      localStorage.setItem(this.CLAVE_RECORDAR, recordar ? 'si' : 'no');
    } catch {
      // Sin almacenamiento la preferencia no sobrevive, pero el borrado sí ocurre.
    }
    if (recordar) {
      this.guardarBorrador();
    } else {
      this.limpiarBorrador();
    }
  }

  private guardarBorrador(): void {
    // La casilla manda: si el cliente dijo que no, no se guarda nada.
    if (!this.recordarDatos()) return;
    try {
      localStorage.setItem(this.CLAVE_BORRADOR, JSON.stringify({
        ...this.form.getRawValue(),
        // Va con el resto a propósito: sin ella, al recargar toda ciudad puesta
        // por el autorrelleno pasaría a contar como escrita por el cliente, y
        // dejaríamos de corregirla al cambiar el código postal.
        ciudadAutorrellenada: this.ciudadAutorrellenada(),
        // El pedido ya creado viaja con el borrador. Sin esto, recargar la
        // página perdía el identificador y la siguiente visita al pago creaba
        // un pedido nuevo, dejando el anterior huérfano en la base de datos
        // para siempre. Le pasaría a cualquiera que recargue, pierda la
        // conexión o vuelva con el botón atrás.
        pedidoId: this.pedidoId(),
      }));
    } catch {
      // Almacenamiento bloqueado o lleno. No se avisa de nada: el formulario
      // sigue funcionando igual, solo que sin memoria entre visitas.
    }
  }

  private recuperarBorrador(): void {
    try {
      // La preferencia primero, y en positivo: solo se recupera nada si el
      // cliente marcó la casilla expresamente en una visita anterior. Si no hay
      // preferencia guardada, no la hubo: no se restaura nada.
      const recordar = localStorage.getItem(this.CLAVE_RECORDAR);
      if (recordar !== 'si') {
        this.recordarDatos.set(false);
        return;
      }
      this.recordarDatos.set(true);

      const guardado = localStorage.getItem(this.CLAVE_BORRADOR);
      if (!guardado) return;
      const datos = JSON.parse(guardado);
      // `patchValue` ignora las claves que no existan en el formulario, así que
      // un borrador de una versión anterior no puede colarse por ningún hueco.
      if (!datos || typeof datos !== 'object') return;
      this.form.patchValue(datos);
      this.ciudadAutorrellenada.set(datos.ciudadAutorrellenada === true);
      // Recuperar el pedido es lo que evita que una recarga deje el anterior
      // huérfano. El servidor comprueba por su cuenta que siga siendo
      // reutilizable: si ya se cobró, responde que está cerrado y se crea otro.
      if (typeof datos.pedidoId === 'string') this.pedidoId.set(datos.pedidoId);
    } catch {
      // Si lo guardado no se puede leer, se empieza en blanco. Nunca se rompe.
    }
  }

  /**
   * Borra el borrador. Lo llamará el paso del pago al confirmar el pedido: a
   * partir de ahí los datos ya viven en el pedido y no hay motivo para dejarlos
   * también en el equipo del cliente.
   */
  limpiarBorrador(): void {
    try {
      localStorage.removeItem(this.CLAVE_BORRADOR);
    } catch {
      // Si no se puede borrar, tampoco pasa nada grave.
    }
  }

  /**
   * Al cambiar de país, la opción elegida puede no existir en la zona nueva.
   *
   * En ese caso se borra la elección, no se sustituye por la primera de la zona:
   * escribir "Alemania" no debería asignarte un envío alemán sin preguntarte.
   */
  private alCambiarDestino(): void {
    // Mientras las tarifas no hayan llegado, `opciones()` está vacío y no
    // significa "no hay envíos": significa "todavía no lo sabemos". Sin este
    // guardia se borraría un envío perfectamente válido recuperado del
    // borrador, solo porque la consulta a Firestore aún no ha respondido.
    const elegido = this.form.controls.servicioEnvio.value;
    if (elegido && !this.cargandoTarifas() && !this.opciones().some(o => o.id === elegido)) {
      this.form.controls.servicioEnvio.setValue('');
    }
    this.avisoCodigoPostal.set('');
    this.programarBusquedaCiudad();
  }

  // ── Autorrelleno de la ciudad a partir del código postal ────────────────
  //
  // País + código postal identifican una localidad sin ambigüedad; el código
  // por sí solo no, porque el mismo número existe en varios países. Por eso se
  // consulta solo cuando ya hay país elegido.
  //
  // Es una ayuda, no un requisito: si el servicio no responde, no cubre ese
  // país o devuelve un código desconocido, no pasa nada y el cliente escribe la
  // ciudad a mano. Nunca bloquea ni muestra errores — esto es la pantalla de
  // pagar, y ninguna comodidad justifica arriesgar una venta.

  buscandoCiudad = signal(false);
  /** Para poder corregir la ciudad si cambia el código, pero sin pisar nunca
   *  lo que el cliente haya escrito él mismo. */
  private ciudadAutorrellenada = signal(false);

  private temporizadorCp?: ReturnType<typeof setTimeout>;
  private peticionCp?: AbortController;

  /** Ciudad que devuelve el servicio cuando no coincide con la escrita. */
  ciudadSugerida = signal('');
  /** Aviso cuando el código no existe en un país del que sí tenemos datos. */
  avisoCodigoPostal = signal('');

  nombreDelPais(codigo: string): string {
    return nombrePais(codigo, 'en');
  }

  /** Lo llama el propio campo al teclear: a partir de ahí la ciudad es del
   *  cliente y el autorrelleno deja de tocarla. */
  alEscribirCiudad(): void {
    this.ciudadAutorrellenada.set(false);
    this.ciudadSugerida.set('');
  }

  aceptarSugerencia(): void {
    this.form.controls.ciudad.setValue(this.ciudadSugerida());
    this.ciudadAutorrellenada.set(true);
    this.ciudadSugerida.set('');
  }

  private programarBusquedaCiudad(): void {
    clearTimeout(this.temporizadorCp);
    // Medio segundo de espera: así no se lanza una consulta por cada tecla.
    this.temporizadorCp = setTimeout(() => this.buscarCiudad(), 500);
  }

  /**
   * Países que el servicio de códigos postales cubre de verdad, comprobados uno
   * a uno con peticiones reales.
   *
   * Sirve para distinguir dos cosas que el servicio responde igual: un código
   * equivocado y un país que simplemente no tiene datos. Solo en los países de
   * esta lista un "no encontrado" significa que el código está mal.
   */
  private readonly PAISES_CON_CODIGOS = [
    'ES', 'US', 'DE', 'FR', 'IT', 'GB', 'PT', 'NL', 'BE', 'AT', 'CH', 'DK',
    'SE', 'NO', 'FI', 'PL', 'JP', 'IN', 'BR', 'MX', 'CA', 'AU', 'NZ', 'TR', 'RU',
  ];

  private async buscarCiudad(): Promise<void> {
    const pais = this.pais();
    const cp = this.codigoPostal().trim();
    // La consulta se hace siempre que haya país y código, aunque la ciudad ya
    // esté escrita: si no, nunca podríamos detectar que no encajan.
    if (!pais || cp.length < 3) return;

    this.peticionCp?.abort();
    const control = new AbortController();
    this.peticionCp = control;
    this.buscandoCiudad.set(true);

    try {
      const url = `https://api.zippopotam.us/${pais.toLowerCase()}/${encodeURIComponent(cp)}`;
      const respuesta = await fetch(url, { signal: control.signal });

      if (!respuesta.ok) {
        // Solo avisamos si sabemos que ese país sí tiene datos; si no, el
        // silencio es lo correcto y el cliente sigue sin enterarse de nada.
        if (this.PAISES_CON_CODIGOS.includes(pais.toUpperCase())) {
          this.avisoCodigoPostal.set(`we couldn't find this code in ${this.nombreDelPais(pais)}`);
        }
        return;
      }
      this.avisoCodigoPostal.set('');

      const datos = await respuesta.json();
      const localidad: string | undefined = datos?.places?.[0]?.['place name'];
      if (!localidad) return;

      const ciudadActual = this.form.controls.ciudad.value.trim();

      if (!ciudadActual || this.ciudadAutorrellenada()) {
        this.form.controls.ciudad.setValue(localidad);
        this.ciudadAutorrellenada.set(true);
        this.ciudadSugerida.set('');
      } else if (ciudadActual.toLowerCase() !== localidad.toLowerCase()) {
        // La consulta funcionó y devuelve otra ciudad: aquí sí hay motivo para
        // dudar, así que se sugiere sin imponer. Cuando la consulta no devuelve
        // nada no se dice nada, porque un "no encontrado" puede significar
        // tanto un código equivocado como un país que el servicio no cubre.
        this.ciudadSugerida.set(localidad);
      }
    } catch {
      // Silencio deliberado: sin cobertura, sin conexión o código desconocido,
      // el formulario sigue funcionando exactamente igual.
    } finally {
      if (this.peticionCp === control) this.buscandoCiudad.set(false);
    }
  }

  /** Fuera de la UE hay aduanas, y conviene decirlo antes de cobrar. */
  avisoAduanas = computed(() => {
    const UE = ['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE'];
    const pais = this.pais();
    return !!pais && !UE.includes(pais);
  });

  precio(valor: number): string {
    return '€ ' + valor.toFixed(2);
  }

  /**
   * Identificador único de cada línea del pedido (mismo producto con distinta
   * talla o color son líneas distintas).
   *
   * Vive aquí y no dentro del `track` de la plantilla a propósito: el
   * compilador de Angular no admite expresiones complejas ahí — un `??` dentro
   * de un `track` genera código roto que compila bien pero falla al ejecutarse,
   * y se lleva por delante todo el bloque de plantilla donde esté.
   */
  claveItem(item: CartItem): string {
    return `${item.productId}|${item.size ?? ''}|${item.color ?? ''}`;
  }

  /**
   * Abre un documento legal por encima del checkout, sin navegar.
   *
   * Navegar aqui cuesta la compra. En la misma pestana, quien no marco
   * «recordar mis datos» vuelve al formulario vacio. En una pestana nueva los
   * datos sobreviven, pero el usuario no sabe que tiene dos pestanas: lee,
   * busca como volver, pulsa el unico enlace que ve --«SHOP»-- y acaba en la
   * tienda con el pedido abandonado donde ya no mira.
   *
   * Asi lee, cierra, y sigue donde estaba.
   */
  abrirLegal(slug: string): void {
    this.bottomSheet.open(LegalSheetComponent, {
      data: { slug },
      panelClass: 'hoja-legal-panel',
      // Sin esto Material anuncia la hoja como «Dialog» a un lector de
      // pantalla, que no dice nada de lo que hay dentro.
      ariaLabel: 'Legal document',
    });
  }
}
