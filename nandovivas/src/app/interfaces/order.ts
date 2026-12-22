/** Lo que devuelve la función `getOrder`. No es el documento de Firestore tal
 *  cual: el servidor filtra por lista blanca y deja fuera los identificadores
 *  de Stripe, la marca de idempotencia y las notas internas. */

export interface LineaPedido {
  nombre: string;
  size: string;
  color: string;
  cantidad: number;
  precioUnitarioCentimos: number;
  centimos: number;
}

export interface Pedido {
  id: string;
  numero: string;
  /** `pendiente` mientras el aviso de Stripe no ha llegado al servidor. */
  estado: 'pendiente' | 'pagado' | 'enviado' | string;
  creado: string | null;
  pagado: string | null;
  enviado: string | null;
  cliente: { nombre: string; email: string; telefono: string };
  direccion: {
    linea1: string;
    linea2: string;
    ciudad: string;
    codigoPostal: string;
    pais: string;
  };
  lineas: LineaPedido[];
  envio: { servicioNombre: string; plazo: string; centimos: number; gratis: boolean };
  totales: { subtotalCentimos: number; envioCentimos: number; totalCentimos: number };
  seguimiento: string | null;
}

/** Un apunte interno de un pedido. Lo ve quien gestiona la tienda, nunca el cliente. */
export interface NotaPedido {
  id: string;
  texto: string;
  /** `null` en la nota heredada del campo antiguo, que no guardó fecha. */
  fecha: string | null;
  /** Correo de quien la escribió; vacío en la heredada. */
  autor: string;
  importante: boolean;
}

/** Lo que devuelve `listOrders`: lo mismo, más lo que solo ve el panel. */
export interface PedidoPanel extends Pedido {
  /** ¿Salió el correo de confirmación? `null` si no consta. */
  emailEnviado: boolean | null;
  /** ¿Salió el aviso de que el paquete va de camino? `null` si no consta. */
  avisoEnviado: boolean | null;
  /** Si se deshizo un envío avisando al cliente: ¿salió el aviso? `null` si no consta. */
  correccionEnviada: boolean | null;
  /** ¿Lo ha abierto alguien del panel? Si no, se marca en la lista. */
  visto: boolean;
  /** Cuándo se imprimió la etiqueta. Desde ahí, está en preparación. */
  etiquetaImpresa: string | null;
  /** Apuntes internos, del más antiguo al más nuevo. El cliente no los ve. */
  notas: NotaPedido[];
  /** Identificador del cobro en Stripe. */
  pagoId: string | null;
}
