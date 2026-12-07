import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { ShippingService, TARIFAS_INICIALES } from '../../../services/shipping.service';
import { ServicioEnvio, ZonaEnvio } from '../../../interfaces/shipping';
import { CONTINENTES, nombrePais } from '../../../shared/countries';
import { conflictosEntreZonas } from '../../../shared/zonas-envio';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';

/**
 * Tarifas de envío.
 *
 * Dos vistas, como en cualquier tienda: una lista con el resumen de todas las
 * zonas, y un editor que muestra una sola zona cada vez. Los países se eligen
 * por su nombre, nunca tecleando códigos — una errata ahí dejaría un país
 * entero sin poder comprar y nadie se enteraría.
 */
@Component({
  selector: 'app-shipping-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './shipping-settings.component.html',
  styleUrls: ['./shipping-settings.component.css'],
})
export class ShippingSettingsComponent implements OnInit, PantallaConCambios {
  private shippingService = inject(ShippingService);

  readonly continentes = CONTINENTES;
  readonly nombrePais = nombrePais;

  zonas          = signal<ZonaEnvio[]>([]);
  private guardado = signal<string>(''); // copia de lo último guardado, para poder cancelar

  cargando   = signal(true);
  guardando  = signal(false);
  sinGuardar = signal(false);   // la tabla mostrada es todavía la propuesta de partida
  mensaje    = signal('');

  editando   = signal<number | null>(null);
  busqueda   = signal('');
  avanzado   = signal(false);
  /** Continentes desplegados. Al abrir una zona solo se abren los que ya tienen
   *  países elegidos: si la zona es europea, África o Asia estorban. */
  abiertos   = signal<string[]>([]);
  /** El catálogo de países está oculto mientras no se quiera cambiar nada:
   *  verlo abierto bajo la lista de la zona hacía parecer que esos países
   *  también formaban parte de ella. */
  catalogo   = signal(false);

  // Confirmaciones: el botón cambia de texto en vez de abrir un diálogo
  confirmandoZona     = signal<string | null>(null);
  confirmandoServicio = signal<string | null>(null);
  confirmandoCancelar = signal(false);


  hayCambios = computed(() => JSON.stringify(this.zonas()) !== this.guardado());

  zonaActual = computed<ZonaEnvio | null>(() => {
    const i = this.editando();
    return i === null ? null : this.zonas()[i] ?? null;
  });

  ngOnInit(): void {
    // take(1): se lee una vez. Sin esto, un cambio en Firestore pisaría lo que
    // Nando esté editando en pantalla.
    this.shippingService.getSettings().pipe(take(1)).subscribe(ajustes => {
      const guardadas = ajustes?.zonas?.length ? ajustes.zonas : null;
      this.sinGuardar.set(!guardadas);
      const zonas = structuredClone(guardadas ?? TARIFAS_INICIALES.zonas);
      this.zonas.set(zonas);
      // Si no había nada guardado, la propuesta cuenta como cambio pendiente.
      this.guardado.set(guardadas ? JSON.stringify(zonas) : '');
      this.cargando.set(false);
    });
  }

  // ── Navegación ──────────────────────────────────────────────────────────
  editarZona(indice: number): void {
    this.editando.set(indice);
    this.busqueda.set('');
    this.avanzado.set(false);
    const zona = this.zonas()[indice];
    // Una zona nueva no tiene países: ahí el catálogo sí debe abrirse solo.
    this.catalogo.set(!zona?.paises.length);
    this.abiertos.set(
      zona ? CONTINENTES.filter(c => c.paises.some(p => zona.paises.includes(p))).map(c => c.nombre) : []
    );
    this.limpiarConfirmaciones();
  }

  /** Un continente se muestra abierto si se ha desplegado a mano, o si hay una
   *  búsqueda en curso (para que las coincidencias no queden escondidas). */
  estaAbierto(nombre: string): boolean {
    return !!this.busqueda().trim() || this.abiertos().includes(nombre);
  }

  alternarContinente(nombre: string): void {
    this.abiertos.update(lista =>
      lista.includes(nombre) ? lista.filter(n => n !== nombre) : [...lista, nombre]
    );
  }

  /** Los países de la zona, con su nombre, para verlos sin rastrear el catálogo. */
  paisesElegidos(zona: ZonaEnvio): string[] {
    return zona.paises.filter(c => c !== '*').map(c => nombrePais(c)).sort((a, b) => a.localeCompare(b, 'es'));
  }

  volverALista(): void {
    this.editando.set(null);
    this.limpiarConfirmaciones();
  }

  private limpiarConfirmaciones(): void {
    this.confirmandoZona.set(null);
    this.confirmandoServicio.set(null);
    this.confirmandoCancelar.set(false);
  }

  tocado(): void {
    this.mensaje.set('');
    this.zonas.update(z => [...z]); // fuerza recálculo de hayCambios
  }

  // ── Resumen para la lista ───────────────────────────────────────────────
  resumenPrecios(zona: ZonaEnvio): string {
    if (!zona.servicios.length) return '—';
    const precios = zona.servicios.map(s => Number(s.precio) || 0);
    const min = Math.min(...precios);
    const max = Math.max(...precios);
    return min === max ? `${this.euros(min)}` : `${this.euros(min)} – ${this.euros(max)}`;
  }

  euros(valor: number): string {
    return Number(valor).toFixed(2).replace('.', ',') + ' €';
  }

  resumenPaises(zona: ZonaEnvio): string {
    if (zona.paises.includes('*')) return 'Todos los demás países';
    if (zona.paises.length <= 3) return zona.paises.map(c => nombrePais(c)).join(', ');
    return `${zona.paises.length} países`;
  }

  // ── Zonas ───────────────────────────────────────────────────────────────
  anadirZona(): void {
    this.zonas.update(zonas => [
      ...zonas,
      { id: 'zona-' + Date.now(), nombre: '', paises: [], gratisDesde: null, servicios: [] },
    ]);
    this.editarZona(this.zonas().length - 1);
    this.tocado();
  }

  pedirBorrarZona(zona: ZonaEnvio): void {
    this.confirmandoZona.set(this.confirmandoZona() === zona.id ? null : zona.id);
  }

  borrarZona(zona: ZonaEnvio): void {
    this.zonas.update(zonas => zonas.filter(z => z !== zona));
    this.confirmandoZona.set(null);
    if (this.editando() !== null) this.volverALista();
    this.tocado();
  }

  /** El orden manda: se aplica la primera zona que encaja con el destino. */
  moverZona(indice: number, direccion: -1 | 1): void {
    const destino = indice + direccion;
    this.zonas.update(zonas => {
      if (destino < 0 || destino >= zonas.length) return zonas;
      const copia = [...zonas];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return copia;
    });
    this.tocado();
  }

  // ── Países ──────────────────────────────────────────────────────────────
  paisesVisibles(paises: string[]): string[] {
    const texto = this.busqueda().trim().toLowerCase();
    if (!texto) return paises;
    return paises.filter(c => nombrePais(c).toLowerCase().includes(texto) || c.toLowerCase().includes(texto));
  }

  tienePais(zona: ZonaEnvio, codigo: string): boolean {
    return zona.paises.includes(codigo);
  }

  alternarPais(zona: ZonaEnvio, codigo: string): void {
    zona.paises = this.tienePais(zona, codigo)
      ? zona.paises.filter(c => c !== codigo)
      : [...zona.paises, codigo];
    this.tocado();
  }

  anadirContinente(zona: ZonaEnvio, paises: string[]): void {
    const nuevos = paises.filter(c => !zona.paises.includes(c));
    zona.paises = [...zona.paises, ...nuevos];
    this.tocado();
  }

  quitarContinente(zona: ZonaEnvio, paises: string[]): void {
    zona.paises = zona.paises.filter(c => !paises.includes(c));
    this.tocado();
  }

  contarDelContinente(zona: ZonaEnvio, paises: string[]): number {
    return paises.filter(c => zona.paises.includes(c)).length;
  }

  alternarComodin(zona: ZonaEnvio): void {
    this.alternarPais(zona, '*');
  }

  // ── Opciones de envío ───────────────────────────────────────────────────
  anadirServicio(zona: ZonaEnvio): void {
    zona.servicios = [
      ...zona.servicios,
      { id: 'servicio-' + Date.now(), nombre: '', precio: 0, plazo: '', entregaEnPunto: false },
    ];
    this.tocado();
  }

  pedirBorrarServicio(servicio: ServicioEnvio): void {
    this.confirmandoServicio.set(this.confirmandoServicio() === servicio.id ? null : servicio.id);
  }

  borrarServicio(zona: ZonaEnvio, servicio: ServicioEnvio): void {
    zona.servicios = zona.servicios.filter(s => s !== servicio);
    this.confirmandoServicio.set(null);
    this.tocado();
  }

  // ── Avanzado: prefijos de código postal ─────────────────────────────────
  prefijosComoTexto(zona: ZonaEnvio): string {
    return (zona.cpPrefijos ?? []).join(', ');
  }

  cambiarPrefijos(zona: ZonaEnvio, texto: string): void {
    const prefijos = texto.split(',').map(p => p.trim()).filter(Boolean);
    zona.cpPrefijos = prefijos.length ? prefijos : undefined;
    this.tocado();
  }

  // ── Validación ──────────────────────────────────────────────────────────
  /**
   * Avisos que NO bloquean: describen decisiones legítimas que conviene tomar a
   * conciencia. Enviar solo a unos países concretos es una opción de negocio
   * válida, no un error.
   */
  avisos = computed<string[]>(() => {
    const zonas = this.zonas();
    if (zonas.length && !zonas.some(z => z.paises.includes('*'))) {
      return ['Ninguna zona recoge «todos los demás países». Quien compre desde un país que no esté en la lista verá que no hay envíos a su destino. Es correcto si solo quieres enviar a los países listados.'];
    }
    return [];
  });

  /** Problemas que sí bloquean el guardado: dejarían la tienda rota. */
  problemas = computed<string[]>(() => {
    const avisos: string[] = [];
    const zonas = this.zonas();

    if (!zonas.length) avisos.push('No hay ninguna zona definida.');
    for (const zona of zonas) {
      const nombre = zona.nombre.trim() || 'sin nombre';
      if (!zona.nombre.trim()) avisos.push('Hay una zona sin nombre.');
      if (!zona.paises.length) avisos.push(`La zona «${nombre}» no tiene ningún país.`);
      if (!zona.servicios.length) avisos.push(`La zona «${nombre}» no tiene opciones de envío.`);
      for (const servicio of zona.servicios) {
        if (!servicio.nombre.trim()) avisos.push(`Hay una opción sin nombre en «${nombre}».`);
        if (!(Number(servicio.precio) >= 0)) avisos.push(`Precio no válido en «${nombre}».`);
      }
    }
    // Zonas que se pisan: el comodín en dos, o un país repetido.
    avisos.push(...conflictosEntreZonas(zonas, c => nombrePais(c)));
    return avisos;
  });

  // ── Salir con cambios sin guardar ───────────────────────────────────────

  /**
   * La llama el guardia de la ruta cuando el usuario elige salir perdiendo lo
   * escrito. Reutiliza el botón «Cancelar», que ya restaura la copia de lo
   * último guardado.
   */
  descartarCambios(): void {
    this.cancelarCambios();
  }

  /**
   * Cerrar la pestaña, recargar o teclear otra dirección NO pasa por el
   * router, así que el guardia no se entera. Solo el navegador puede frenar
   * eso, y a cambio pone su propio texto: desde 2016 no se puede personalizar
   * —se usaba para engañar—, así que aquí solo se decide si sale o no.
   */
  @HostListener('window:beforeunload', ['$event'])
  avisarAlCerrar(evento: BeforeUnloadEvent): void {
    if (!this.hayCambios()) return;
    evento.preventDefault();
    evento.returnValue = '';   // lo que aún piden los navegadores antiguos
  }

  // ── Guardar y cancelar ──────────────────────────────────────────────────
  pedirCancelar(): void {
    this.confirmandoCancelar.set(!this.confirmandoCancelar());
  }

  cancelarCambios(): void {
    const guardado = this.guardado();
    if (guardado) {
      this.zonas.set(JSON.parse(guardado));
    } else {
      this.zonas.set(structuredClone(TARIFAS_INICIALES.zonas));
    }
    this.limpiarConfirmaciones();
    this.editando.set(null);
    this.mensaje.set('Cambios descartados.');
  }

  async guardar(): Promise<void> {
    if (this.guardando() || this.problemas().length) return;
    this.guardando.set(true);
    this.mensaje.set('');
    try {
      const zonas = this.zonas();
      await this.shippingService.saveSettings({ zonas });
      this.guardado.set(JSON.stringify(zonas));
      this.sinGuardar.set(false);
      this.mensaje.set('Cambios guardados.');
    } catch {
      this.mensaje.set('No se pudieron guardar los cambios.');
    } finally {
      this.guardando.set(false);
      this.limpiarConfirmaciones();
    }
  }
}
