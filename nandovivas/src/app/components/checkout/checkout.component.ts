import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { take } from 'rxjs';
import { CartService } from '../../services/cart.service';
import { CartItem } from '../../interfaces/product';
import { ShippingService } from '../../services/shipping.service';
import { ServicioEnvio, ZonaEnvio } from '../../interfaces/shipping';
import { nombrePais, paisesOrdenados } from '../../shared/countries';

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
 */
@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css'],
})
export class CheckoutComponent implements OnInit {
  readonly cartService = inject(CartService);
  private shippingService = inject(ShippingService);
  private titleService = inject(Title);

  readonly paises = paisesOrdenados('en');

  zonas = signal<ZonaEnvio[]>([]);
  cargandoTarifas = signal(true);

  // Datos del comprador
  nombre       = signal('');
  email        = signal('');
  direccion    = signal('');
  direccion2   = signal('');
  ciudad       = signal('');
  codigoPostal = signal('');
  pais         = signal('');
  telefono     = signal('');

  servicioElegido = signal<string>('');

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

  servicio = computed<ServicioEnvio | null>(() => {
    const opciones = this.opciones();
    return opciones.find(o => o.id === this.servicioElegido()) ?? opciones[0] ?? null;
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

  datosCompletos = computed(() =>
    !!this.nombre().trim() &&
    this.emailValido() &&
    !!this.direccion().trim() &&
    !!this.ciudad().trim() &&
    !!this.codigoPostal().trim() &&
    !!this.pais() &&
    !!this.servicio()
  );

  emailValido = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email().trim()));

  /**
   * Validación.
   *
   * Un error solo se muestra cuando el campo ya se ha visitado, o cuando se
   * intenta continuar: avisar de que algo falta antes de que a nadie le haya
   * dado tiempo a escribirlo resulta hostil.
   */
  private tocados = signal<string[]>([]);
  intentoContinuar = signal(false);

  marcarTocado(campo: string): void {
    if (!this.tocados().includes(campo)) this.tocados.update(t => [...t, campo]);
  }

  error(campo: string): string {
    if (!this.tocados().includes(campo) && !this.intentoContinuar()) return '';
    switch (campo) {
      case 'nombre':    return this.nombre().trim() ? '' : 'Please enter your name.';
      case 'email':
        if (!this.email().trim()) return 'Please enter your email.';
        return this.emailValido() ? '' : 'This email address doesn\'t look right.';
      case 'direccion': return this.direccion().trim() ? '' : 'Please enter your address.';
      case 'ciudad':    return this.ciudad().trim() ? '' : 'Please enter your city.';
      case 'cp':        return this.codigoPostal().trim() ? '' : 'Please enter your postal code.';
      case 'pais':      return this.pais() ? '' : 'Please select your country.';
      // El teléfono es opcional, pero si se escribe debe poder marcarse: se
      // admiten cifras, espacios, +, guiones y paréntesis, y nada más. No se
      // bloquean las teclas, porque eso rompería el pegado y el autorrelleno.
      case 'telefono': {
        const valor = this.telefono().trim();
        if (!valor) return '';
        return /^[0-9+()\s.-]+$/.test(valor) ? '' : 'Phone numbers can only contain digits, spaces and + ( ) -';
      }
      default: return '';
    }
  }

  /** Al pulsar Continuar con datos incompletos: se revelan los errores y se
   *  lleva la vista al primero, en vez de dejar un botón apagado sin explicar. */
  continuar(): void {
    this.intentoContinuar.set(true);
    if (!this.datosCompletos()) {
      queueMicrotask(() => {
        document.querySelector('.campo-error, .mensaje-envio.sin-envio')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }
    // El pago se monta en el siguiente paso.
  }

  ngOnInit(): void {
    this.titleService.setTitle('Checkout — Nando Vivas');
    this.shippingService.getSettings().pipe(take(1)).subscribe(ajustes => {
      this.zonas.set(ajustes?.zonas ?? []);
      this.cargandoTarifas.set(false);
    });
  }

  elegirServicio(id: string): void {
    this.servicioElegido.set(id);
  }

  /** Al cambiar de país, la opción elegida puede no existir en la zona nueva. */
  alCambiarDestino(): void {
    const opciones = this.opciones();
    if (!opciones.some(o => o.id === this.servicioElegido())) {
      this.servicioElegido.set(opciones[0]?.id ?? '');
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

  alEscribirCiudad(valor: string): void {
    this.ciudad.set(valor);
    this.ciudadAutorrellenada.set(false);
    this.ciudadSugerida.set('');
  }

  aceptarSugerencia(): void {
    this.ciudad.set(this.ciudadSugerida());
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

      if (!this.ciudad().trim() || this.ciudadAutorrellenada()) {
        this.ciudad.set(localidad);
        this.ciudadAutorrellenada.set(true);
        this.ciudadSugerida.set('');
      } else if (this.ciudad().trim().toLowerCase() !== localidad.toLowerCase()) {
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
}
