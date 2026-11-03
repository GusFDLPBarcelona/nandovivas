import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { LegalService } from '../../services/legal.service';
import { DocumentoLegal } from '../../interfaces/legal';

/**
 * El pie con los enlaces a los textos legales.
 *
 * Existe por una razón concreta: hasta hoy los cinco documentos estaban
 * publicados y eran inalcanzables desde la tienda. Un texto legal al que no se
 * puede llegar es lo mismo que no tenerlo.
 *
 * Va aquí y no solo en la hoja de Contact porque son dos sitios distintos para
 * quien navega: a Contact se entra a hablar con alguien, y los textos legales
 * se buscan abajo. Quien va a pagar comprueba que están, aunque no los lea.
 */
@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.css',
})
export class FooterComponent {
  private legalService = inject(LegalService);

  /**
   * Los documentos activos, ya ordenados por el servicio.
   *
   * Es una escucha viva: si Nando publica o retira un documento desde el panel,
   * los enlaces de aquí cambian solos sin que nadie recargue.
   *
   * El `catchError` no es decoración. Si Firestore falla o alguien cambia las
   * reglas, un observable con error tiraría el componente, y con él el pie de
   * TODAS las páginas. Sin enlaces el sitio sigue funcionando; con el pie roto
   * no funciona nada.
   *
   * Pero el error SE REGISTRA antes de tragarselo. La primera version callaba
   * del todo, y cuando la consulta falló de verdad el pie salió vacío con la
   * consola limpia: no había nada que mirar. Un fallo silencioso es peor que
   * uno ruidoso, porque no deja rastro por donde empezar.
   */
  documentos = toSignal(
    this.legalService.listar().pipe(
      catchError((error) => {
        console.error('No se pudieron leer los textos legales para el pie:', error);
        return of([] as DocumentoLegal[]);
      }),
    ),
    { initialValue: [] as DocumentoLegal[] },
  );
}
