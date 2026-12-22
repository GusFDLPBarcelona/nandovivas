/**
 * Qué campos de un pedido salen del servidor.
 *
 * Está en un solo sitio porque lo usan dos funciones: `getOrder`, que enseña su
 * pedido al cliente, y `listOrders`, que se los enseña todos a Nando. Es una
 * lista blanca: se nombra lo que SÍ sale, y así un campo interno que se añada
 * mañana no se escapa por olvido.
 */

/** Las fechas de Firestore no son fechas de JavaScript; sin esto llegarían al
 *  navegador como un objeto con segundos y nanosegundos. */
function aIso(valor: any): string | null {
  return typeof valor?.toDate === "function" ? valor.toDate().toISOString() : null;
}

/** Lo que puede ver el cliente de su propio pedido. */
export function pedidoParaCliente(id: string, pedido: any) {
  return {
    id,
    numero: pedido.numero ?? "",
    estado: pedido.estado ?? "pendiente",
    creado: aIso(pedido.creado),
    pagado: aIso(pedido.pagado),
    enviado: aIso(pedido.enviado),
    cliente: {
      nombre: pedido.cliente?.nombre ?? "",
      email: pedido.cliente?.email ?? "",
      telefono: pedido.cliente?.telefono ?? "",
    },
    direccion: {
      linea1: pedido.direccion?.linea1 ?? "",
      linea2: pedido.direccion?.linea2 ?? "",
      ciudad: pedido.direccion?.ciudad ?? "",
      codigoPostal: pedido.direccion?.codigoPostal ?? "",
      pais: pedido.direccion?.pais ?? "",
    },
    lineas: (pedido.lineas ?? []).map((l: any) => ({
      nombre: l.nombre ?? "",
      size: l.size ?? "",
      color: l.color ?? "",
      cantidad: l.cantidad ?? 0,
      precioUnitarioCentimos: l.precioUnitarioCentimos ?? 0,
      centimos: l.centimos ?? 0,
    })),
    envio: {
      servicioNombre: pedido.envio?.servicioNombre ?? "",
      plazo: pedido.envio?.plazo ?? "",
      centimos: pedido.envio?.centimos ?? 0,
      gratis: pedido.envio?.gratis === true,
    },
    totales: {
      subtotalCentimos: pedido.totales?.subtotalCentimos ?? 0,
      envioCentimos: pedido.totales?.envioCentimos ?? 0,
      totalCentimos: pedido.totales?.totalCentimos ?? 0,
    },
    seguimiento: pedido.seguimiento ?? null,
  };
}

/** Lo mismo, más lo que solo le interesa a quien gestiona la tienda. */
export function pedidoParaPanel(id: string, pedido: any) {
  return {
    ...pedidoParaCliente(id, pedido),
    // `null` es «no consta»: los pedidos anteriores a esta marca no la tienen.
    emailEnviado: typeof pedido.emailEnviado === "boolean" ? pedido.emailEnviado : null,
    /** Lo mismo, con el aviso de que el paquete ha salido. */
    avisoEnviado: typeof pedido.avisoEnviado === "boolean" ? pedido.avisoEnviado : null,
    /** Si se deshizo el envío avisando al cliente: ¿salió el aviso? */
    correccionEnviada: typeof pedido.correccionEnviada === "boolean" ? pedido.correccionEnviada : null,
    /** ¿Lo ha abierto alguien del panel? Sin el campo, no: así los pedidos nuevos
     *  salen marcados sin que el cobro ni el webhook tengan que saber de esto. */
    visto: pedido.visto === true,
    /** Cuándo se imprimió la etiqueta por primera vez. */
    etiquetaImpresa: aIso(pedido.etiquetaImpresa),
    /** Apunte de Nando. El cliente no la ve nunca. */
    nota: pedido.nota ?? "",
    /** Para abrir el cobro en Stripe. */
    pagoId: pedido.stripe?.paymentIntentId ?? null,
  };
}

export interface CambioPedido {
  id: string;
  /** Estos dos solo vienen si cambian: lo que no viene, no se toca. */
  seguimiento?: string;
  nota?: string;
  /** Se ha impreso la etiqueta: el pedido pasa a estar en preparación. */
  etiqueta: boolean;
  /** Marcarlo como enviado y avisar al cliente. */
  enviar: boolean;
  /** Deshacer un envío: vuelve a «en preparación». El seguimiento se conserva. */
  deshacer: boolean;
  /** Alguien ha abierto el pedido en el panel. Solo se puede poner a verdadero. */
  visto: boolean;
  /** Solo con `deshacer`: además, escribir al cliente para corregir el aviso. */
  avisar: boolean;
}

/** Lee lo que manda el panel. `null` si no tiene la forma esperada. */
export function leerCambio(cuerpo: any): CambioPedido | null {
  const { id, seguimiento, nota, etiqueta, enviar, deshacer, avisar, visto } = cuerpo ?? {};
  // Sin barras: con una, Firestore leería otra ruta en vez de un pedido.
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;

  // Enviar y deshacer a la vez no tiene sentido: se rechaza en vez de elegir uno.
  if (enviar === true && deshacer === true) return null;

  const cambio: CambioPedido = {
    id,
    etiqueta: etiqueta === true,
    enviar: enviar === true,
    deshacer: deshacer === true,
    visto: visto === true,
    // Avisar sin deshacer no significa nada: no se arrastra.
    avisar: deshacer === true && avisar === true,
  };
  if (seguimiento !== undefined) {
    if (typeof seguimiento !== "string" || seguimiento.length > 100) return null;
    cambio.seguimiento = seguimiento.replace(/\s+/g, " ").trim();
  }
  if (nota !== undefined) {
    if (typeof nota !== "string" || nota.length > 2000) return null;
    cambio.nota = nota.trim();
  }

  const vacio = cambio.seguimiento === undefined && cambio.nota === undefined;
  return vacio && !cambio.etiqueta && !cambio.enviar && !cambio.deshacer && !cambio.visto ? null : cambio;
}

/** Saca el token de la cabecera `Authorization: Bearer …`. */
export function tokenDeCabecera(cabecera: unknown): string | null {
  const partes = /^Bearer (\S+)$/.exec(typeof cabecera === "string" ? cabecera : "");
  return partes ? partes[1] : null;
}
