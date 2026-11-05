import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { ConfirmarSalidaService } from '../services/confirmar-salida.service';

/**
 * Lo que una pantalla debe saber hacer para que el guardia pueda protegerla.
 *
 * Se pide el mínimo a propósito: el guardia no sabe qué se está editando ni
 * cómo se detectan los cambios. Cada pantalla ya tiene su forma de saberlo
 * —`hayCambios` en Shipping y Legal, `form.dirty` en los formularios— y así no
 * hay que reescribir ninguna para protegerla.
 */
export interface PantallaConCambios {
  /** `true` si hay algo escrito que todavía no está en Firestore. */
  hayCambios(): boolean;

  /**
   * Deshacer lo escrito. Opcional, pero conviene tenerlo.
   *
   * Normalmente la pantalla se destruye al salir y da igual, pero si esa
   * navegación se queda a medias —otro guardia, un módulo que no carga— el
   * usuario se queda delante de unos cambios que cree haber tirado y de un
   * botón invitándole a guardarlos. Los guardaría.
   */
  descartarCambios?(): void;
}

/**
 * Impide salir de una pantalla del panel con cambios sin guardar.
 *
 * Cubre los caminos que pasan por el router: los enlaces de la barra lateral y
 * la flecha de atrás del navegador. Cerrar la pestaña o recargar NO pasa por
 * aquí —el router no se entera— y se cubre aparte, con `beforeunload` en cada
 * pantalla.
 */
export const cambiosSinGuardarGuard: CanDeactivateFn<PantallaConCambios> = async (pantalla) => {
  if (!pantalla?.hayCambios()) return true;

  const salir = await inject(ConfirmarSalidaService).preguntar();
  if (salir) pantalla.descartarCambios?.();
  return salir;
};
