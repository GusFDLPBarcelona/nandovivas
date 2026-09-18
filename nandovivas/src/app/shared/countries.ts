/**
 * Países agrupados por continente, para el selector de zonas de envío.
 *
 * Solo se guardan los códigos ISO de dos letras. Los nombres los traduce el
 * propio navegador con `Intl.DisplayNames`, así que no hay doscientos nombres
 * escritos a mano que mantener ni que corregir.
 */

export interface Continente {
  nombre: string;
  paises: string[];
}

export const CONTINENTES: Continente[] = [
  {
    nombre: 'Europa',
    paises: [
      'AD', 'AL', 'AM', 'AT', 'AZ', 'BA', 'BE', 'BG', 'BY', 'CH', 'CY', 'CZ',
      'DE', 'DK', 'EE', 'ES', 'FI', 'FO', 'FR', 'GB', 'GE', 'GI', 'GR', 'HR',
      'HU', 'IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MC', 'MD', 'ME', 'MK',
      'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS', 'RU', 'SE', 'SI', 'SK', 'SM',
      'TR', 'UA', 'VA',
    ],
  },
  {
    nombre: 'América',
    paises: [
      'AR', 'BO', 'BR', 'CA', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'GT', 'HN',
      'JM', 'MX', 'NI', 'PA', 'PE', 'PR', 'PY', 'SV', 'US', 'UY', 'VE',
    ],
  },
  {
    nombre: 'Asia',
    paises: [
      'AE', 'BD', 'BH', 'BN', 'CN', 'HK', 'ID', 'IL', 'IN', 'JO', 'JP', 'KH',
      'KR', 'KW', 'KZ', 'LA', 'LB', 'LK', 'MM', 'MN', 'MO', 'MY', 'NP', 'OM',
      'PH', 'PK', 'QA', 'SA', 'SG', 'TH', 'TW', 'UZ', 'VN',
    ],
  },
  {
    nombre: 'África',
    paises: [
      'AO', 'BF', 'BI', 'BJ', 'BW', 'CD', 'CG', 'CI', 'CM', 'CV', 'DZ', 'EG',
      'ET', 'GA', 'GH', 'GM', 'GN', 'GQ', 'KE', 'LR', 'LY', 'MA', 'MG', 'ML',
      'MR', 'MU', 'MW', 'MZ', 'NA', 'NE', 'NG', 'RW', 'SC', 'SD', 'SN', 'SO',
      'TD', 'TG', 'TN', 'TZ', 'UG', 'ZA', 'ZM', 'ZW',
    ],
  },
  {
    nombre: 'Oceanía',
    paises: ['AU', 'FJ', 'NC', 'NZ', 'PF', 'PG', 'SB', 'VU', 'WS'],
  },
];

const traductores = new Map<string, Intl.DisplayNames | null>();

function traductor(idioma: string): Intl.DisplayNames | null {
  if (!traductores.has(idioma)) {
    try {
      traductores.set(
        idioma,
        typeof Intl !== 'undefined' && 'DisplayNames' in Intl
          ? new Intl.DisplayNames([idioma], { type: 'region' })
          : null
      );
    } catch {
      traductores.set(idioma, null);
    }
  }
  return traductores.get(idioma) ?? null;
}

/**
 * Nombre del país. En español para el panel de administración, en inglés para
 * la tienda — que está en inglés. Si el navegador no sabe traducirlo, devuelve
 * el código, que siempre es mejor que una casilla vacía.
 */
export function nombrePais(codigo: string, idioma: 'es' | 'en' = 'es'): string {
  if (codigo === '*') {
    return idioma === 'en' ? 'All other countries' : 'Todos los demás países';
  }
  try {
    return traductor(idioma)?.of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
}

/** Todos los países del catálogo, ordenados por nombre en el idioma pedido. */
export function paisesOrdenados(idioma: 'es' | 'en' = 'es'): { codigo: string; nombre: string }[] {
  return CONTINENTES.flatMap(c => c.paises)
    .map(codigo => ({ codigo, nombre: nombrePais(codigo, idioma) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, idioma));
}
