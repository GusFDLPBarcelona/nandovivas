import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { environment } from '../../../environments/environment';
import { PedidoPanel } from '../../interfaces/order';

/**
 * Los pedidos, para el panel.
 *
 * Es el único servicio del panel que no lee Firestore directamente: `orders`
 * está cerrada a los navegadores porque lleva datos personales. Se piden a una
 * función del servidor, que comprueba en el token quién pregunta.
 */
@Injectable()
export class OrdersAdminService {
  private auth = inject(Auth);

  async listar(): Promise<PedidoPanel[]> {
    const datos = await this.pedir(environment.listOrdersUrl, {}, 'No se han podido cargar los pedidos.');
    return datos.pedidos ?? [];
  }

  /** Guarda el seguimiento y la nota. Con `enviar`, además lo marca como
   *  enviado y el servidor avisa al cliente por correo. */
  async guardar(cambio: { id: string; seguimiento: string; nota: string; enviar: boolean }): Promise<PedidoPanel> {
    const datos = await this.pedir(environment.updateOrderUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cambio),
    }, 'No se ha podido guardar el pedido.');
    return datos.pedido;
  }

  private async pedir(url: string, opciones: RequestInit, siFalla: string): Promise<any> {
    const token = await this.auth.currentUser?.getIdToken();
    if (!token) throw new Error('La sesión ha caducado. Vuelve a entrar.');

    let respuesta: Response;
    try {
      respuesta = await fetch(url, {
        ...opciones,
        headers: { ...opciones.headers, Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new Error('No se ha podido conectar. Comprueba la conexión y vuelve a intentarlo.');
    }

    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos?.error ?? siFalla);
    return datos;
  }
}
