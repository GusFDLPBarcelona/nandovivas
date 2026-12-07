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

/**
 * Zonas que se pisan entre sí. Devuelve un mensaje por conflicto, listo para
 * enseñárselo a Nando; el panel no deja guardar mientras haya alguno.
 *
 * Dos casos, los dos vistos en noviembre de 2026:
 *   - El comodín en más de una zona. resolverZona se queda con el primero y el
 *     otro no se aplica nunca: así recibió Argentina la tarifa española.
 *   - Un país en dos zonas. Gana la primera de la lista, en silencio.
 *
 * Las zonas con prefijos de código postal NO cuentan para el segundo caso:
 * Canarias comparte «ES» con España a propósito, y la separa el código postal.
 *
 * `nombre` traduce el código de país para el mensaje; se recibe de fuera para
 * que esta función no dependa del idioma.
 */
export function conflictosEntreZonas(zonas: ZonaEnvio[], nombre: (codigo: string) => string = c => c): string[] {
  const conflictos: string[] = [];
  const etiqueta = (z: ZonaEnvio) => z.nombre.trim() || 'sin nombre';

  const conComodin = zonas.filter(z => z.paises.includes('*'));
  if (conComodin.length > 1) {
    conflictos.push(`«Todos los demás países» está marcado en ${conComodin.length} zonas: ${conComodin.map(etiqueta).join(', ')}. Solo puede tenerlo una.`);
  }

  const dondeEsta = new Map<string, string[]>();
  for (const zona of zonas.filter(z => !z.cpPrefijos?.length)) {
    for (const codigo of zona.paises) {
      if (codigo === '*') continue;
      dondeEsta.set(codigo, [...(dondeEsta.get(codigo) ?? []), etiqueta(zona)]);
    }
  }
  for (const [codigo, nombres] of dondeEsta) {
    if (nombres.length > 1) {
      const cuantas = nombres.length === 2 ? 'dos' : String(nombres.length);
      conflictos.push(`${nombre(codigo)} está en ${cuantas} zonas: ${nombres.join(', ')}. Quítalo de una.`);
    }
  }

  return conflictos;
}
