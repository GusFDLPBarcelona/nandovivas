import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { ShippingService, TARIFAS_INICIALES } from '../../../services/shipping.service';
import { ServicioEnvio, ZonaEnvio } from '../../../interfaces/shipping';

/**
 * Tarifas de envío.
 *
 * La primera vez que se abre, si no hay nada guardado, la pantalla aparece
 * rellena con la tabla de partida: así solo hay que revisarla y guardar.
 */
@Component({
  selector: 'app-shipping-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './shipping-settings.component.html',
  styleUrls: ['./shipping-settings.component.css'],
})
export class ShippingSettingsComponent implements OnInit {
  private shippingService = inject(ShippingService);

  zonas        = signal<ZonaEnvio[]>([]);
  cargando     = signal(true);
  guardando    = signal(false);
  hayCambios   = signal(false);
  sinGuardar   = signal(false); // true mientras la tabla mostrada sea la de partida
  mensaje      = signal('');

  ngOnInit(): void {
    // take(1): se lee una sola vez. Sin esto, cualquier cambio en Firestore
    // sobrescribiría lo que Nando esté editando en pantalla.
    this.shippingService.getSettings().pipe(take(1)).subscribe(ajustes => {
      const guardadas = ajustes?.zonas?.length ? ajustes.zonas : null;
      this.sinGuardar.set(!guardadas);
      this.zonas.set(structuredClone(guardadas ?? TARIFAS_INICIALES.zonas));
      this.cargando.set(false);
    });
  }

  marcarCambio(): void {
    this.hayCambios.set(true);
    this.mensaje.set('');
  }

  paisesComoTexto(zona: ZonaEnvio): string {
    return zona.paises.join(', ');
  }

  cambiarPaises(zona: ZonaEnvio, texto: string): void {
    zona.paises = texto
      .split(',')
      .map(p => p.trim().toUpperCase())
      .filter(Boolean);
    this.marcarCambio();
  }

  prefijosComoTexto(zona: ZonaEnvio): string {
    return (zona.cpPrefijos ?? []).join(', ');
  }

  cambiarPrefijos(zona: ZonaEnvio, texto: string): void {
    const prefijos = texto.split(',').map(p => p.trim()).filter(Boolean);
    zona.cpPrefijos = prefijos.length ? prefijos : undefined;
    this.marcarCambio();
  }

  anadirServicio(zona: ZonaEnvio): void {
    zona.servicios.push({
      id: 'servicio-' + Date.now(),
      nombre: '',
      precio: 0,
      plazo: '',
      entregaEnPunto: false,
    });
    this.marcarCambio();
  }

  quitarServicio(zona: ZonaEnvio, servicio: ServicioEnvio): void {
    zona.servicios = zona.servicios.filter(s => s !== servicio);
    this.marcarCambio();
  }

  anadirZona(): void {
    this.zonas.update(zonas => [
      ...zonas,
      {
        id: 'zona-' + Date.now(),
        nombre: '',
        paises: [],
        gratisDesde: null,
        servicios: [],
      },
    ]);
    this.marcarCambio();
  }

  quitarZona(zona: ZonaEnvio): void {
    this.zonas.update(zonas => zonas.filter(z => z !== zona));
    this.marcarCambio();
  }

  /** Sube o baja una zona: el orden importa, porque gana la primera que encaja. */
  moverZona(indice: number, direccion: -1 | 1): void {
    const destino = indice + direccion;
    this.zonas.update(zonas => {
      if (destino < 0 || destino >= zonas.length) return zonas;
      const copia = [...zonas];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return copia;
    });
    this.marcarCambio();
  }

  problemas(): string[] {
    const avisos: string[] = [];
    const zonas = this.zonas();

    if (!zonas.length) avisos.push('No hay ninguna zona definida.');
    if (!zonas.some(z => z.paises.includes('*'))) {
      avisos.push('Ninguna zona recoge el resto del mundo (país "*"): los destinos no listados no podrán comprar.');
    }
    for (const zona of zonas) {
      if (!zona.nombre.trim()) avisos.push('Hay una zona sin nombre.');
      if (!zona.paises.length) avisos.push(`La zona «${zona.nombre || 'sin nombre'}» no tiene países.`);
      if (!zona.servicios.length) avisos.push(`La zona «${zona.nombre || 'sin nombre'}» no tiene servicios de envío.`);
      for (const servicio of zona.servicios) {
        if (!servicio.nombre.trim()) avisos.push(`Hay un servicio sin nombre en «${zona.nombre}».`);
        if (servicio.precio < 0 || !Number.isFinite(Number(servicio.precio))) {
          avisos.push(`Precio no válido en «${servicio.nombre}» (${zona.nombre}).`);
        }
      }
    }
    return avisos;
  }

  async guardar(): Promise<void> {
    if (this.guardando() || this.problemas().length) return;
    this.guardando.set(true);
    this.mensaje.set('');
    try {
      await this.shippingService.saveSettings({ zonas: this.zonas() });
      this.hayCambios.set(false);
      this.sinGuardar.set(false);
      this.mensaje.set('Tarifas guardadas.');
    } catch {
      this.mensaje.set('No se pudieron guardar las tarifas.');
    } finally {
      this.guardando.set(false);
    }
  }
}
