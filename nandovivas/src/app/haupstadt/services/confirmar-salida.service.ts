import { Injectable, signal } from '@angular/core';

/**
 * El aviso de «hay cambios sin guardar», compartido por todo el panel.
 *
 * Vive en un servicio y no en cada pantalla por una razón práctica: el diálogo
 * se dibuja UNA vez, en el layout. Si cada pantalla llevara el suyo habría
 * cinco copias del mismo HTML y del mismo CSS, y la sexta pantalla que alguien
 * añada no lo tendría.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmarSalidaService {
  /** El layout dibuja el diálogo cuando esto es `true`. */
  readonly preguntando = signal(false);

  /** La respuesta que el guardia está esperando, abierta hasta que se pulse. */
  private responder: ((salir: boolean) => void) | null = null;

  /**
   * Muestra el aviso y espera. La promesa se queda abierta a propósito: la
   * navegación está detenida mientras tanto.
   */
  preguntar(): Promise<boolean> {
    // Puede llegar una segunda pregunta sin haberse contestado la primera: el
    // fondo del diálogo tapa la barra lateral, pero NO la flecha de atrás del
    // navegador, que está fuera de la página. Se cancela la anterior —manda la
    // última intención—, porque si no su promesa se queda abierta para siempre
    // y esa navegación nunca se resuelve ni se descarta.
    this.responder?.(false);

    this.preguntando.set(true);
    return new Promise<boolean>(resolve => {
      this.responder = resolve;
    });
  }

  /** Los dos botones del aviso. `true` sale perdiendo lo escrito. */
  contestar(salir: boolean): void {
    this.preguntando.set(false);
    const responder = this.responder;
    this.responder = null;
    responder?.(salir);
  }
}
