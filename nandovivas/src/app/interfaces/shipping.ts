/**
 * Tarifas de envío.
 *
 * Se guardan en Firestore (`settings/shipping`) y las edita Nando desde
 * Haupstadt. El servidor las lee al crear cada cobro: el precio del envío, como
 * el de los productos, nunca se acepta desde el navegador.
 */

export interface ServicioEnvio {
  id: string;
  nombre: string;          // lo que ve el cliente: "InPost — punto de recogida"
  precio: number;          // en euros
  plazo: string;           // "3-6 días laborables"
  entregaEnPunto: boolean; // true = punto de recogida o taquilla; false = domicilio
}

export interface ZonaEnvio {
  id: string;
  nombre: string;
  /** Códigos ISO de país ("ES", "FR"…). El comodín "*" recoge todo lo demás. */
  paises: string[];
  /**
   * Prefijos de código postal, opcionales. Sirven para separar destinos que
   * comparten país pero tienen tarifa distinta — Canarias (35, 38), Baleares
   * (07), Ceuta (51) y Melilla (52) son todos "ES".
   */
  cpPrefijos?: string[];
  /** Importe de pedido a partir del cual el envío no se cobra. null = nunca. */
  gratisDesde?: number | null;
  servicios: ServicioEnvio[];
}

export interface ShippingSettings {
  zonas: ZonaEnvio[];
}
