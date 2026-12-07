/**
 * Conversor mínimo de Markdown a HTML, para los textos legales.
 *
 * No es un Markdown completo y no pretende serlo: cubre exactamente lo que hace
 * falta para escribir una política —títulos, párrafos, listas, negrita, cursiva
 * y enlaces— y nada más. Se eligió frente a una librería por dos motivos: el
 * subconjunto es pequeño y lo definimos nosotros, y así controlamos con
 * exactitud qué HTML acaba en la página.
 *
 * ── Seguridad ──
 *
 * Lo primero que hace es escapar el HTML del texto de entrada. Quien escriba el
 * documento no puede, ni queriendo ni sin querer, meter etiquetas: si teclea
 * `<script>` verá `<script>` escrito en la página, no un script ejecutándose.
 * Las únicas etiquetas que salen de aquí son las que ponemos nosotros.
 *
 * Angular sanea además lo que se pinta con `[innerHTML]`, así que hay dos
 * barreras y no una.
 *
 * ── Lo que admite ──
 *
 *   ## Título                 → <h2>
 *   ### Subtítulo             → <h3>
 *   - punto                   → <ul><li>
 *   **negrita**               → <strong>
 *   *cursiva*                 → <em>
 *   [texto](https://…)        → <a>
 *   algo@dominio.com          → <span class="copiar"> (se copia al pulsarlo;
 *                                 la pista «click to copy» la pone el CSS)
 *   línea en blanco           → separa párrafos
 *   salto simple dentro de un párrafo → <br>
 */

/** Deja el texto inofensivo antes de tocar nada más. */
function escapar(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Marcas que viven dentro de una línea: negrita, cursiva y enlaces.
 *
 * El orden importa: la negrita (`**`) se resuelve antes que la cursiva (`*`),
 * porque si no, los dos asteriscos de la negrita se comerían como una cursiva
 * vacía.
 */
function enLinea(texto: string): string {
  return texto
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    // Solo http y https: un enlace `javascript:` escrito a mano no pasa de aquí.
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    )
    // Un correo escrito tal cual se vuelve pulsable para copiarlo. No se usa
    // `mailto:` a proposito: abre el programa de correo del sistema, y quien
    // use Gmail o Outlook en el navegador se encuentra con que no pasa nada.
    //
    // Va en un <span> con clase y sin atributos `data-`: el saneador de Angular
    // mantiene `span` y `class` con seguridad, pero no todos los atributos. El
    // correo se lee luego del propio texto del elemento. Si algun dia el
    // saneador se llevara la clase por delante, el correo seguiria viendose
    // como texto normal: se pierde la comodidad, no la informacion.
    //
    // Solo fuera de los enlaces. Dentro del href, el <span> romperia la
    // direccion; y como texto de un enlace, pulsarlo ya lleva a otro sitio.
    // Se trocea por los <a> que acaban de crearse y se convierte el correo
    // solo en los trozos de en medio.
    .split(/(<a [^>]*>.*?<\/a>)/)
    .map((trozo) =>
      trozo.startsWith('<a ')
        ? trozo
        : trozo.replace(
            /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
            '<span class="copiar">$1</span>',
          ),
    )
    .join('');
}

export function renderizarMarkdown(fuente: string): string {
  if (!fuente) return '';

  const texto = escapar(fuente).replace(/\r\n/g, '\n');

  // Un bloque es lo que va entre dos líneas en blanco. Es la unidad con la que
  // razona Markdown: un párrafo, una lista, un título.
  const bloques = texto.split(/\n\s*\n/);
  const salida: string[] = [];

  for (const bruto of bloques) {
    const bloque = bruto.trim();
    if (!bloque) continue;

    // ── Título ──
    const titulo = bloque.match(/^(#{2,3})\s+(.*)$/);
    if (titulo) {
      const nivel = titulo[1].length; // 2 o 3
      salida.push(`<h${nivel}>${enLinea(titulo[2].trim())}</h${nivel}>`);
      continue;
    }

    // ── Lista ──
    // Se exige que TODAS las líneas del bloque empiecen por guion: si solo
    // empieza alguna, es un párrafo que casualmente contiene un guion.
    const lineas = bloque.split('\n');
    if (lineas.every((l) => /^\s*-\s+/.test(l))) {
      const puntos = lineas
        .map((l) => `<li>${enLinea(l.replace(/^\s*-\s+/, '').trim())}</li>`)
        .join('');
      salida.push(`<ul>${puntos}</ul>`);
      continue;
    }

    // ── Párrafo ──
    // Un salto de línea suelto dentro del párrafo se respeta: en un texto legal
    // suele ser deliberado (una dirección, una enumeración corta).
    salida.push(`<p>${lineas.map((l) => enLinea(l.trim())).join('<br>')}</p>`);
  }

  return salida.join('');
}
