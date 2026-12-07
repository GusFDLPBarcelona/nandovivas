import { ZonaEnvio } from '../interfaces/shipping';

/**
 * Elige la zona de envío que corresponde a un destino.
 *
 * Orden de búsqueda, de lo más concreto a lo más general:
 *   1. Zonas con prefijos de código postal (Canarias, Baleares…).
 *   2. Zonas que nombran el país.
 *   3. La zona comodín «*», si existe.
 *
 * El navegador la usa para enseñar el precio. El importe que se cobra lo
 * calcula siempre el servidor con su propia copia (functions/src/reglas.ts):
 * si un día cambia una, hay que cambiar la otra.
 *
 * Vive aquí, y no dentro de ShippingService, para poder probarla sin Firestore.
 */
export function resolverZona(zonas: ZonaEnvio[], pais: string, codigoPostal = ''): ZonaEnvio | null {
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
