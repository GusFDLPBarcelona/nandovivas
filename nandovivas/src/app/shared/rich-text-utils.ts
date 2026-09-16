/**
 * Limpieza del texto enriquecido que se escribe (o se pega) en el admin.
 *
 * Los campos del admin son `contenteditable`, así que al pegar desde Word o desde
 * una web el navegador arrastra el marcado de origen: tipografías, tamaños,
 * colores y espaciados ajenos al diseño del sitio. De ahí venía que unas fichas
 * se vieran a 16px y otras a 13px.
 *
 * Esta función deja pasar únicamente lo que tiene sentido en una descripción:
 * negrita, cursiva, subrayado y la separación en párrafos. Todo lo demás —incluidos los
 * saltos sueltos y los bloques vacíos— se descarta, de modo que el espaciado
 * vertical lo decide siempre el CSS del sitio y nunca el texto guardado.
 */
const ETIQUETAS_PERMITIDAS = ['b', 'strong', 'i', 'em', 'u'];

export function sanitizeRichText(html: string): string {
  if (!html) return '';
  const CORTE = '\u0000';
  const bloques = html
    // Límites de bloque (párrafos, divs del editor y saltos dobles) → un solo corte
    .replace(/<\/?(?:p|div)[^>]*>/gi, CORTE)
    .replace(/(?:<br[^>]*>\s*){2,}/gi, CORTE)
    .split(CORTE)
    .map(limpiarBloque)
    .filter(tieneTexto);

  return bloques.map(bloque => `<p>${bloque}</p>`).join('');
}

function limpiarBloque(html: string): string {
  return html
    // Etiquetas permitidas: se conservan pero sin ningún atributo
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (etiqueta, nombre: string) => {
      const n = nombre.toLowerCase();
      if (n === 'br') return '<br>';
      if (!ETIQUETAS_PERMITIDAS.includes(n)) return '';
      return etiqueta.startsWith('</') ? `</${n}>` : `<${n}>`;
    })
    // Saltos pegados al principio o al final del bloque: los decide el CSS
    .replace(/^(?:\s|<br>)+/i, '')
    .replace(/(?:\s|<br>)+$/i, '')
    .trim();
}

function tieneTexto(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
}

/**
 * Separa una descripción antigua en sus dos partes: el texto descriptivo y los
 * detalles técnicos que iban debajo del encabezado "Details:" / "Product details:".
 *
 * Se usa solo en la migración de las fichas que se escribieron cuando ambos
 * compartían un único campo. El encabezado desaparece del texto porque a partir
 * de ahora lo pone la propia web.
 *
 * Si no encuentra ningún encabezado, devuelve todo como descripción y los
 * detalles vacíos — nunca inventa una separación.
 */
export function splitDescriptionAndDetails(html: string): { description: string; details: string } {
  const limpio = sanitizeRichText(html);
  const bloques = limpio.split(/(?=<p>)/).filter(Boolean);

  for (let i = 0; i < bloques.length; i++) {
    if (!/^(product\s+)?details\s*:?/i.test(soloTexto(bloques[i]))) continue;

    const description = bloques.slice(0, i).join('');
    const restoDelBloque = bloques[i]
      .replace(/^<p>/, '')
      .replace(/<\/p>$/, '')
      .replace(/<b>\s*(product\s+)?details\s*:?\s*(<br>)?\s*<\/b>/i, '')
      .replace(/(product\s+)?details\s*:?/i, '')
      .replace(/^(?:\s|<br>|<\/?b>|<\/?i>|<\/?u>|<\/?strong>|<\/?em>)+/i, '');

    const details = [restoDelBloque, ...bloques.slice(i + 1).map(quitarParrafo)]
      .filter(bloque => soloTexto(bloque).length > 0)
      .map(bloque => `<p>${bloque}</p>`)
      .join('');

    return { description, details };
  }
  return { description: limpio, details: '' };
}

function quitarParrafo(html: string): string {
  return html.replace(/^<p>/, '').replace(/<\/p>$/, '');
}

function soloTexto(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}
