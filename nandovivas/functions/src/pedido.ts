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
    /** Apuntes internos de quien gestiona la tienda. El cliente no los ve nunca. */
    notas: notasParaPanel(pedido),
    /** Para abrir el cobro en Stripe. */
    pagoId: pedido.stripe?.paymentIntentId ?? null,
  };
}

export interface CambioPedido {
  id: string;
  /** Solo viene si cambia: lo que no viene, no se toca. */
  seguimiento?: string;
  /** Operaciones con las notas. Como mucho UNA por petición. */
  notaNueva?: string;
  notaBorrar?: string;
  notaEstrella?: { id: string; importante: boolean };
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
  const { id, seguimiento, notaNueva, notaBorrar, notaEstrella, etiqueta, enviar, deshacer, avisar, visto } = cuerpo ?? {};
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

  // Una sola operación de notas por petición: más de una se rechaza en vez de
  // elegir cuál hacer.
  const operaciones = [notaNueva, notaBorrar, notaEstrella].filter((o) => o !== undefined).length;
  if (operaciones > 1) return null;
  if (notaNueva !== undefined) {
    if (typeof notaNueva !== "string") return null;
    const texto = notaNueva.trim();
    if (texto.length === 0 || texto.length > MAX_TEXTO_NOTA) return null;
    cambio.notaNueva = texto;
  }
  if (notaBorrar !== undefined) {
    if (!esIdDeNota(notaBorrar)) return null;
    cambio.notaBorrar = notaBorrar;
  }
  if (notaEstrella !== undefined) {
    if (!esIdDeNota(notaEstrella?.id) || typeof notaEstrella.importante !== "boolean") return null;
    cambio.notaEstrella = { id: notaEstrella.id, importante: notaEstrella.importante };
  }

  const sinNada = cambio.seguimiento === undefined && operaciones === 0;
  return sinNada && !cambio.etiqueta && !cambio.enviar && !cambio.deshacer && !cambio.visto ? null : cambio;
}

// ── Notas internas ──────────────────────────────────────────────────────────
//
// Una lista por pedido, guardada dentro del propio documento. Máximo pequeño a
// propósito (el volumen de la tienda es bajo): subirlo es cambiar un número.

export const MAX_NOTAS = 5;
export const MAX_TEXTO_NOTA = 500;

/** Una nota tal como se guarda y tal como sale hacia el panel. */
export interface Nota {
  id: string;
  texto: string;
  /** `null` solo en la nota heredada del campo antiguo, que no guardó fecha. */
  fecha: Date | null;
  /** Correo de quien la escribió; vacío en la heredada. */
  autor: string;
  importante: boolean;
}

function esIdDeNota(id: unknown): id is string {
  return typeof id === "string" && /^[\w-]{1,64}$/.test(id);
}

/** Convierte lo guardado (Timestamp de Firestore o Date) en fecha, o `null`. */
function aFecha(valor: any): Date | null {
  if (valor instanceof Date) return valor;
  return typeof valor?.toDate === "function" ? valor.toDate() : null;
}

/**
 * Las notas de un pedido, tal como están guardadas. Un pedido anterior a esto
 * tiene una sola nota en el campo de texto `nota`: se lee como la primera de la
 * lista, sin fecha ni autor (no se guardaron), y se mueve a `notas` la primera
 * vez que alguien escribe.
 */
export function notasGuardadas(pedido: any): Nota[] {
  if (Array.isArray(pedido?.notas)) {
    return pedido.notas
      .filter((n: any) => n && typeof n.texto === "string" && esIdDeNota(n.id))
      .map((n: any) => ({
        id: n.id,
        texto: n.texto,
        fecha: aFecha(n.fecha),
        autor: typeof n.autor === "string" ? n.autor : "",
        importante: n.importante === true,
      }));
  }
  const antigua = typeof pedido?.nota === "string" ? pedido.nota.trim() : "";
  return antigua ? [{ id: "antigua", texto: antigua, fecha: null, autor: "", importante: false }] : [];
}

/** Lo que sale hacia el panel: fechas como texto ISO, igual que el resto. */
export function notasParaPanel(pedido: any) {
  return notasGuardadas(pedido).map((n) => ({ ...n, fecha: n.fecha ? n.fecha.toISOString() : null }));
}

export type ResultadoNotas = { notas: Nota[] } | { codigo: 404 | 409; error: string };

/**
 * Aplica UNA operación de notas a la lista actual. No toca Firestore: devuelve
 * la lista nueva, o por qué no se puede. `ahora` e `idNuevo` entran de fuera
 * para que sea comprobable.
 */
export function aplicarNotas(
  actuales: Nota[],
  cambio: Pick<CambioPedido, "notaNueva" | "notaBorrar" | "notaEstrella">,
  autor: string,
  ahora: Date,
  idNuevo: string,
): ResultadoNotas {
  if (cambio.notaNueva !== undefined) {
    if (actuales.length >= MAX_NOTAS) {
      return { codigo: 409, error: `Un pedido admite como mucho ${MAX_NOTAS} notas. Borra alguna para añadir otra.` };
    }
    return { notas: [...actuales, { id: idNuevo, texto: cambio.notaNueva, fecha: ahora, autor, importante: false }] };
  }
  const id = cambio.notaBorrar ?? cambio.notaEstrella?.id;
  if (id !== undefined && !actuales.some((n) => n.id === id)) {
    return { codigo: 404, error: "Esa nota ya no existe. Pulsa «Actualizar»." };
  }
  if (cambio.notaBorrar !== undefined) {
    return { notas: actuales.filter((n) => n.id !== cambio.notaBorrar) };
  }
  if (cambio.notaEstrella) {
    const { id: idEstrella, importante } = cambio.notaEstrella;
    return { notas: actuales.map((n) => (n.id === idEstrella ? { ...n, importante } : n)) };
  }
  return { notas: actuales };
}

/** Saca el token de la cabecera `Authorization: Bearer …`. */
export function tokenDeCabecera(cabecera: unknown): string | null {
  const partes = /^Bearer (\S+)$/.exec(typeof cabecera === "string" ? cabecera : "");
  return partes ? partes[1] : null;
}
