/**
 * Un documento legal: condiciones de venta, privacidad, cookies…
 *
 * Viven en Firestore y no en el código para que Nando pueda editarlos desde
 * Haupstadt sin pedir un despliegue. El precio de sacarlos de git es perder el
 * fechado que daba el control de versiones, y por eso cada guardado deja una
 * copia en la subcolección `versiones`: si alguien discute una venta de hace
 * dos años, hay que poder demostrar qué decían las condiciones ESE día.
 */
export interface DocumentoLegal {
  /** El identificador de la URL: `/legal/returns`, `/legal/privacy`… */
  id: string;
  /** El título que se ve en la página y en el enlace del pie. */
  titulo: string;
  /** El contenido, en Markdown. Ver `shared/markdown.ts` para qué se admite. */
  cuerpo: string;
  /** Posición en la línea de enlaces del pie. */
  orden: number;
  /** Un documento desactivado no se enlaza ni se puede abrir. */
  activo: boolean;
  /** Cuándo se guardó por última vez, para enseñarlo al pie del texto. */
  actualizado: string | null;
}

/** Una copia fechada de cómo estaba un documento antes de una edición. */
export interface VersionLegal {
  id: string;
  titulo: string;
  cuerpo: string;
  guardado: string | null;
}
