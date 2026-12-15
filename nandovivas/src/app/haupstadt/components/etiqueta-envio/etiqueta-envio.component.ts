import { Component, ViewEncapsulation, input } from '@angular/core';
import { PedidoPanel } from '../../../interfaces/order';
import { nombrePais } from '../../../shared/countries';

/** PROVISIONAL: la calle es inventada. Poner la real antes de usar etiquetas. */
const REMITENTE = {
  nombre: 'Nando Vivas',
  calle: 'Calle del Taller 12',
  ciudad: '08000 Barcelona',
  email: 'info@nandovivas.com',
};

// Sin encapsular: al imprimir tiene que esconder el resto de la página, que
// está fuera de este componente. Sus estilos empiezan todos por `app-etiqueta-envio`.
@Component({
  selector: 'app-etiqueta-envio',
  standalone: true,
  templateUrl: './etiqueta-envio.component.html',
  styleUrl: './etiqueta-envio.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class EtiquetaEnvioComponent {
  pedido = input.required<PedidoPanel>();

  readonly remitente = REMITENTE;
  readonly nombrePais = nombrePais;
}
