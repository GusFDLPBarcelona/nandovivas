import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { environment } from '../../../environments/environment';
import { PedidoPanel } from '../../interfaces/order';

/** Lo que no se incluye, el servidor no lo toca. */
export interface CambioPedido {
  id: string;
  seguimiento?: string;
  /** Notas: como mucho una operación por petición. */
  notaNueva?: string;
  notaBorrar?: string;
  notaEstrella?: { id: string; importante: boolean };
  /** Se ha impreso la etiqueta. */
  etiqueta?: true;
  /** Alguien lo ha abierto: deja de marcarse como sin ver. */
  visto?: true;
  /** Marcarlo como enviado: el servidor avisa al cliente por correo. */
  enviar?: true;
  /** Deshacer el envío: vuelve a «en preparación» y conserva el seguimiento. */
  deshacer?: true;
  /** Solo con `deshacer`: el servidor escribe al cliente para corregir el aviso. */
  avisar?: true;
}

/**
 * En qué punto está un pedido cobrado. «En preparación» lo marca imprimir la
 * etiqueta, y no un botón aparte: un botón que no hace falta se olvida.
 */
export function faseDe(p: PedidoPanel): 'nuevo' | 'preparacion' | 'enviado' {
  if (p.estado === 'enviado') return 'enviado';
  return p.etiquetaImpresa ? 'preparacion' : 'nuevo';
}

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

  /** Devuelve el pedido tal como ha quedado en el servidor. */
  async guardar(cambio: CambioPedido): Promise<PedidoPanel> {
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
