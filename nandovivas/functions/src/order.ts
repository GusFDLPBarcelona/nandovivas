import { onRequest } from "firebase-functions/v2/https";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { pedidoParaCliente } from "./pedido";

/**
 * Devuelve un pedido para la página de confirmación.
 *
 * Existe en vez de leer Firestore desde el navegador por tres motivos:
 *
 *  1. `orders` guarda nombre, dirección, teléfono y email. Abrir la colección
 *     al público para que el cliente vea su pedido la abriría para todos.
 *  2. Aquí decidimos exactamente qué campos salen. Los identificadores de
 *     Stripe, la marca de idempotencia y las notas internas no son asunto del
 *     comprador y no cruzan esta línea.
 *  3. Funciona desde cualquier dispositivo. El enlace del email de confirmación
 *     se abre en el móvil muy a menudo, y ahí no hay ni sesión ni `localStorage`
 *     de la compra.
 *
 * La protección es el propio identificador: son los 20 caracteres aleatorios
 * que genera Firestore, no el número de pedido. El número es correlativo
 * --NV-1015 va después de NV-1014-- así que si fuera la clave, cualquiera
 * pasearía por los pedidos ajenos restando de uno en uno.
 */

let firestore: FirebaseFirestore.Firestore | null = null;
function db(): FirebaseFirestore.Firestore {
  if (!firestore) {
    if (!getApps().length) initializeApp();
    firestore = getFirestore();
  }
  return firestore;
}

export const getOrder = onRequest(
  { region: "europe-west1", invoker: "public" },
  async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    // Que el navegador no vuelva a pedirlo mientras el webhook aún no ha
    // marcado el pedido como pagado: la página consulta varias veces seguidas.
    res.set("Cache-Control", "no-store");

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }
    if (req.method !== "GET") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    const id = String(req.query.id ?? "").trim();
    // El límite no es por seguridad sino por higiene: un identificador de
    // Firestore mide 20 caracteres y cualquier cosa muy larga es basura.
    if (!id || id.length > 64) {
      res.status(400).json({ error: "Missing order id." });
      return;
    }

    let snap;
    try {
      snap = await db().collection("orders").doc(id).get();
    } catch (error) {
      console.error("No se pudo leer el pedido", id, error);
      res.status(500).json({ error: "Could not load your order right now." });
      return;
    }

    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }

    // Qué campos salen se decide en pedido.ts, no aquí.
    res.json(pedidoParaCliente(snap.id, snap.data()));
  },
);
