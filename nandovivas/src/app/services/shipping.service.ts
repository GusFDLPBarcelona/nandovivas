import { Injectable, inject } from '@angular/core';
import { Firestore, doc, docData, setDoc } from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { ShippingSettings, ZonaEnvio } from '../interfaces/shipping';

/**
 * Tarifas de envío guardadas en `settings/shipping`.
 *
 * Mientras Nando no haya guardado nunca la tabla, `TARIFAS_INICIALES` sirve de
 * punto de partida: la pantalla de administración la muestra rellena y basta
 * con revisarla y guardar. Son valores de arranque pensados para pedidos
 * ligeros (una camiseta ronda los 250 g), no tarifas contratadas — conviene
 * contrastarlos con presupuestos reales antes de abrir la tienda.
 *
 * Idiomas: el nombre de la zona es interno y solo lo ve Nando, así que va en
 * español. El nombre del servicio y el plazo SÍ los lee el cliente en el
 * checkout, y la tienda está en inglés — por eso van en inglés.
 */
export const TARIFAS_INICIALES: ShippingSettings = {
  zonas: [
    {
      id: 'es',
      nombre: 'España',
      paises: ['ES'],
      gratisDesde: 70,
      servicios: [
        { id: 'inpost-punto', nombre: 'InPost — Pickup point', precio: 3.5, plazo: '1-3 business days', entregaEnPunto: true },
        { id: 'correos-domicilio', nombre: 'Correos — Home delivery', precio: 5.5, plazo: '2-4 business days', entregaEnPunto: false },
      ],
    },
    {
      id: 'eu-inpost',
      nombre: 'Europa — países con InPost',
      // Los nueve países a los que InPost envía desde España.
      paises: ['PT', 'FR', 'DE', 'IT', 'PL', 'BE', 'NL', 'LU', 'AT'],
      gratisDesde: null,
      servicios: [
        { id: 'inpost-punto', nombre: 'InPost — Pickup point', precio: 7, plazo: '3-6 business days', entregaEnPunto: true },
        { id: 'economico-domicilio', nombre: 'Standard — Home delivery', precio: 9, plazo: '3-6 business days', entregaEnPunto: false },
      ],
    },
    {
      id: 'eu-resto',
      nombre: 'Resto de Europa',
      paises: [
        'AL', 'AD', 'AM', 'AZ', 'BY', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE',
        'FI', 'GE', 'GI', 'GR', 'HU', 'IS', 'IE', 'LV', 'LI', 'LT', 'MT', 'MD',
        'MC', 'ME', 'MK', 'NO', 'RO', 'RS', 'SK', 'SI', 'SE', 'CH', 'TR', 'UA',
        'GB', 'VA', 'SM',
      ],
      gratisDesde: null,
      servicios: [
        { id: 'economico-domicilio', nombre: 'Standard — Home delivery', precio: 10, plazo: '4-8 business days', entregaEnPunto: false },
      ],
    },
    {
      id: 'mundo',
      nombre: 'Resto del mundo',
      paises: ['*'],
      gratisDesde: null,
      servicios: [
        { id: 'correos-internacional', nombre: 'Correos — Home delivery', precio: 25, plazo: '10-20 business days', entregaEnPunto: false },
      ],
    },
  ],
};

@Injectable({ providedIn: 'root' })
export class ShippingService {
  private firestore = inject(Firestore);
  private ref = doc(this.firestore, 'settings', 'shipping');

  getSettings(): Observable<ShippingSettings | null> {
    return docData(this.ref) as Observable<ShippingSettings | null>;
  }

  async saveSettings(data: ShippingSettings): Promise<void> {
    return setDoc(this.ref, { zonas: data.zonas });
  }

  /**
   * Elige la zona que corresponde a un destino. Replica la lógica del servidor
   * para poder mostrar el precio en pantalla; el importe que se cobra lo
   * calcula siempre la función, no esto.
   */
  resolverZona(zonas: ZonaEnvio[], pais: string, codigoPostal = ''): ZonaEnvio | null {
    const paisNormalizado = (pais || '').toUpperCase();
    const cp = (codigoPostal || '').replace(/\s/g, '');

    const conPrefijo = zonas.filter(z => z.cpPrefijos?.length);
    const sinPrefijo = zonas.filter(z => !z.cpPrefijos?.length);

    for (const zona of conPrefijo) {
      if (!zona.paises.includes(paisNormalizado)) continue;
      if (zona.cpPrefijos!.some(p => cp.startsWith(p))) return zona;
    }
    for (const zona of sinPrefijo) {
      if (zona.paises.includes(paisNormalizado)) return zona;
    }
    return sinPrefijo.find(z => z.paises.includes('*')) ?? null;
  }
}
