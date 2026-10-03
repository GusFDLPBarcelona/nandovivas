import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import Stripe from "stripe";
import { enviarConfirmacion } from "./email";

/**
 * Aviso de Stripe cuando un cobro sale bien.
 *
 * Esta función existe porque **el navegador no es fuente fiable**. El cliente
 * puede cerrar la pestaña, quedarse sin batería o perder la cobertura en el
 * segundo exacto que va entre pagar y volver a nuestra página. Si el pedido se
 * confirmara desde ahí, esas compras quedarían cobradas y sin registrar.
 *
 * Stripe, en cambio, avisa de servidor a servidor y **reintenta durante días**
 * hasta recibir un 200. De ahí salen las dos reglas que gobiernan este archivo:
 *
 *  1. Hay que comprobar la FIRMA. Sin eso, cualquiera que conozca la dirección
 *     podría mandar un "pago confirmado" falso y llevarse el género gratis.
 *  2. Hay que ser IDEMPOTENTE. Como Stripe reintenta, el mismo aviso puede
 *     llegar varias veces, y sin un seguro el stock se descontaría de más por
 *     una sola venta.
 */

const claveStripe = defineSecret("STRIPE_SECRET_KEY");
/** El secreto de firma lo da Stripe al crear el endpoint. Es distinto de la
 *  clave secreta de la cuenta y sirve solo para verificar estos avisos. */
const secretoWebhook = defineSecret("STRIPE_WEBHOOK_SECRET");

/** Cuenta desde la que sale la confirmacion: info@nandovivas.com, la misma que
 *  ya usa el formulario de contacto. Al salir de ahi, responder al correo va
 *  directamente a Nando sin necesidad de Reply-To. */
const usuarioCorreo = defineSecret("GMAIL_USER");
const claveCorreo = defineSecret("GMAIL_APP_PASSWORD");

let firestore: FirebaseFirestore.Firestore | null = null;
function db(): FirebaseFirestore.Firestore {
  if (!firestore) {
    if (!getApps().length) initializeApp();
    firestore = getFirestore();
  }
  return firestore;
}

interface LineaPedido {
  productId: string;
  size: string;
  color: string;
  cantidad: number;
}

/**
 * Resta unidades de la combinación exacta comprada y devuelve los campos del
 * producto que hay que escribir.
 *
 * Es el reverso de la comprobación que hace `createPaymentIntent` al cobrar, y
 * tiene que recorrer la misma estructura: el stock vive en el producto, en la
 * talla, en el color, o en la talla dentro del color.
 *
 * Nunca baja de cero. Si llegara a descontar más de lo que hay —algo que no
 * debería ocurrir porque el cobro lo comprueba antes— es preferible un stock en
 * cero que un número negativo que rompa la ficha.
 */
function descontarStock(
  producto: any,
  linea: LineaPedido,
): Record<string, unknown> | null {
  const resta = (valor: unknown) => Math.max(0, (Number(valor) || 0) - linea.cantidad);

  if (!producto.hasColors && !producto.hasSizes) {
    return { stock: resta(producto.stock) };
  }

  if (producto.hasSizes && !producto.hasColors) {
    const tallas = [...(producto.sizes ?? [])];
    const i = tallas.findIndex((t: any) => t.label === linea.size);
    if (i < 0) return null;
    tallas[i] = { ...tallas[i], stock: resta(tallas[i].stock) };
    return { sizes: tallas };
  }

  if (producto.hasColors && !producto.hasSizes) {
    const colores = [...(producto.colors ?? [])];
    const i = colores.findIndex((c: any) => c.name === linea.color);
    if (i < 0) return null;
    colores[i] = { ...colores[i], stock: resta(colores[i].stock) };
    return { colors: colores };
  }

  const colores = [...(producto.colors ?? [])];
  const ic = colores.findIndex((c: any) => c.name === linea.color);
  if (ic < 0) return null;
  const tallas = [...(colores[ic].sizes ?? [])];
  const it = tallas.findIndex((t: any) => t.label === linea.size);
  if (it < 0) return null;
  tallas[it] = { ...tallas[it], stock: resta(tallas[it].stock) };
  colores[ic] = { ...colores[ic], sizes: tallas };
  return { colors: colores };
}

export const stripeWebhook = onRequest(
  {
    region: "europe-west1",
    secrets: [claveStripe, secretoWebhook, usuarioCorreo, claveCorreo],
    invoker: "public",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    const stripe = new Stripe(claveStripe.value());
    const firma = req.headers["stripe-signature"];

    let evento: Stripe.Event;
    try {
      // `rawBody` y no `body`: la firma se calcula sobre los bytes exactos que
      // mandó Stripe, y cualquier reinterpretación del JSON los cambia.
      evento = stripe.webhooks.constructEvent(
        (req as any).rawBody,
        firma as string,
        secretoWebhook.value(),
      );
    } catch (error) {
      // Firma inválida: o no viene de Stripe, o alguien lo está intentando.
      console.error("Webhook con firma no válida:", error);
      res.status(400).send("Invalid signature");
      return;
    }

    // De momento solo interesa el cobro completado. Al resto se le responde que
    // sí para que Stripe no reintente avisos que no pensamos atender.
    if (evento.type !== "payment_intent.succeeded") {
      res.status(200).json({ recibido: true, ignorado: evento.type });
      return;
    }

    const intento = evento.data.object as Stripe.PaymentIntent;
    const orderId = intento.metadata?.orderId;

    if (!orderId) {
      // Sin identificador no hay nada que confirmar, pero se responde 200: si
      // devolviéramos error, Stripe reintentaría eternamente algo irreparable.
      console.error("Cobro sin orderId en metadata:", intento.id);
      res.status(200).json({ recibido: true, sinPedido: true });
      return;
    }

    try {
      // Devuelve el pedido solo si ESTA llamada fue la que lo confirmo. En los
      // reintentos de Stripe devuelve null, y asi el correo sale una sola vez.
      const pedido = await confirmarPedido(orderId, intento.id);

      if (pedido) {
        // Se espera al envio ANTES de responder: lo que queda pendiente despues
        // de res.send() en Cloud Functions puede no llegar a ejecutarse nunca.
        const enviado = await enviarConfirmacion(
          usuarioCorreo.value(),
          claveCorreo.value(),
          String(pedido.cliente?.email ?? ""),
          orderId,
          pedido,
        );
        // Queda anotado para que Nando pueda ver desde el admin a quien no le
        // llego el correo. Si esta anotacion falla no se corta nada: el pedido
        // ya esta cobrado y confirmado, que es lo que importa.
        await db().collection("orders").doc(orderId)
          .update({ emailEnviado: enviado })
          .catch((e) => console.error("No se pudo anotar emailEnviado", orderId, e));
      }

      res.status(200).json({ recibido: true });
    } catch (error) {
      // Aquí sí conviene fallar: si Firestore no respondió, el pedido se quedó
      // sin confirmar y queremos que Stripe lo vuelva a intentar.
      console.error("No se pudo confirmar el pedido", orderId, error);
      res.status(500).json({ error: "No se pudo confirmar el pedido." });
    }
  },
);

/**
 * Marca el pedido como pagado y descuenta el stock, todo o nada.
 *
 * Va dentro de una transacción porque son varias escrituras que deben cuadrar
 * entre sí: si se descontara el stock y fallara el marcado, un reintento de
 * Stripe volvería a descontar.
 */
async function confirmarPedido(orderId: string, paymentIntentId: string): Promise<any | null> {
  const pedidoRef = db().collection("orders").doc(orderId);
  let confirmado: any | null = null;

  await db().runTransaction(async (tx) => {
    // Firestore puede reintentar la transaccion entera si hay conflicto, asi
    // que se parte de cero en cada vuelta y no de lo que dejo la anterior.
    confirmado = null;
    const pedidoSnap = await tx.get(pedidoRef);
    if (!pedidoSnap.exists) {
      console.error("El pedido no existe:", orderId);
      return;
    }

    const pedido = pedidoSnap.data() as any;

    // El seguro contra los reintentos. Stripe reenvía el aviso hasta recibir un
    // 200, y sin esta marca cada reenvío descontaría el stock otra vez.
    if (pedido.stockDescontado === true) {
      console.log("Pedido ya confirmado, no se repite:", orderId);
      return;
    }

    const lineas: LineaPedido[] = pedido.lineas ?? [];

    // Todas las lecturas antes que cualquier escritura: Firestore no admite
    // leer después de haber escrito dentro de una transacción.
    const productos = await Promise.all(
      lineas.map((l) => tx.get(db().collection("products").doc(String(l.productId)))),
    );

    lineas.forEach((linea, i) => {
      const snap = productos[i];
      if (!snap.exists) {
        // El producto se borró entre la compra y el aviso. No es motivo para
        // dejar el pedido sin confirmar: el cliente pagó y hay que servirle.
        console.error("Producto desaparecido al descontar stock:", linea.productId);
        return;
      }
      const cambios = descontarStock(snap.data(), linea);
      if (cambios) tx.update(snap.ref, cambios);
      else console.error("No se encontró la combinación comprada:", linea);
    });

    tx.update(pedidoRef, {
      estado: "pagado",
      pagado: FieldValue.serverTimestamp(),
      stockDescontado: true,
      "stripe.paymentIntentId": paymentIntentId,
    });

    confirmado = pedido;
  });

  return confirmado;
}
