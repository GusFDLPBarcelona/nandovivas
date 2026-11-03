import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { LegalComponent } from '../legal/legal.component';

/**
 * Un documento legal, abierto por encima de la pantalla en la que estabas.
 *
 * Existe por un caso concreto del checkout. Las condiciones hay que poder
 * leerlas antes de pagar, pero cualquier forma de ENSEÑARLAS NAVEGANDO sale
 * cara:
 *
 *  - En la misma pestaña, quien no marcó «recordar mis datos» vuelve y se
 *    encuentra el formulario vacío.
 *  - En una pestaña nueva los datos sobreviven, pero el usuario no se da
 *    cuenta de que hay dos pestañas: lee, busca cómo volver, pulsa el único
 *    enlace que ve —«SHOP»— y acaba en la tienda con el pedido a medias
 *    abandonado en una pestaña que ya no mira.
 *
 * Abriéndolo aquí no se navega: se lee, se cierra, y el formulario sigue
 * exactamente como estaba.
 *
 * No es un patrón nuevo: Contact ya se abre así en todo el sitio.
 *
 * Dentro va el MISMO `LegalComponent` de la página, con `enHoja`. No una copia
 * suya: una copia obligaría a repetir plantilla, estilos del cuerpo y la
 * lógica de copiar correos, y las copias acaban divergiendo.
 */
@Component({
  selector: 'app-legal-sheet',
  standalone: true,
  imports: [LegalComponent],
  templateUrl: './legal-sheet.component.html',
  styleUrl: './legal-sheet.component.css',
})
export class LegalSheetComponent {
  private ref = inject(MatBottomSheetRef<LegalSheetComponent>);

  /** Qué documento mostrar, por su identificador: `terms`, `privacy`… */
  readonly slug = inject<{ slug: string }>(MAT_BOTTOM_SHEET_DATA).slug;

  cerrar(): void {
    this.ref.dismiss();
  }
}
