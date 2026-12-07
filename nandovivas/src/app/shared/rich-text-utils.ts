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
    // Lo que queda con forma de etiqueta sin serlo —una sin cerrar al final,
    // un `<` suelto— se escribe como texto. Sin esto, `<img src=x onerror=…`
    // pasaba entero y el navegador lo cerraba con el </p> de despues.
    .replace(/<(?!\/?(?:b|strong|i|em|u)>|br>)/gi, '&lt;')
    // Saltos pegados al principio o al final del bloque: los decide el CSS
    .replace(/^(?:\s|<br>)+/i, '')
    .replace(/(?:\s|<br>)+$/i, '')
    .trim();
}

function tieneTexto(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
}
