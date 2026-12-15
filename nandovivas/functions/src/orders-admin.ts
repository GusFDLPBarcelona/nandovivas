import { onRequest } from "firebase-functions/v2/https";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { pedidoParaPanel, tokenDeCabecera } from "./pedido";

/**
 * Los pedidos, para el panel.
 *
 * `orders` está cerrada a los navegadores en las reglas de Firestore, también
 * al de Nando, porque lleva los datos personales de los clientes. Se leen desde
 * aquí, y solo después de comprobar quién pregunta.
 */

let firestore: FirebaseFirestore.Firestore | null = null;
function db(): FirebaseFirestore.Firestore {
  if (!firestore) {
    if (!getApps().length) initializeApp();
    firestore = getFirestore();
  }
  return firestore;
}

/**
 * Dice si quien llama es administrador: 200, 401 (no se sabe quién es) o 403
 * (se sabe, y no tiene permiso).
 *
 * El token lo firma Firebase al iniciar sesión, así que no se puede inventar.
 * La lista es la misma colección `admins` que usan las reglas y el guardia.
 */
async function comprobarAdmin(cabecera: unknown): Promise<200 | 401 | 403> {
  const token = tokenDeCabecera(cabecera);
  if (!token) return 401;

  const base = db(); // Deja Firebase iniciado antes de usar getAuth().
  let uid: string;
  try {
    uid = (await getAuth().verifyIdToken(token)).uid;
  } catch {
    return 401;
  }
  return (await base.collection("admins").doc(uid).get()).exists ? 200 : 403;
}

/** Tope de la lista. De sobra hoy; el día que se quede corto, tocará paginar. */
const MAXIMO = 200;

export const listOrders = onRequest(
  // `public` es quién puede LLAMAR a la dirección, no quién recibe datos: de
  // eso se ocupa `comprobarAdmin`. El navegador no sabe identificarse ante
  // Google Cloud, solo ante Firebase.
  { region: "europe-west1", invoker: "public" },
  async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Authorization");
    res.set("Cache-Control", "no-store");

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }
    if (req.method !== "GET") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    try {
      const permiso = await comprobarAdmin(req.headers.authorization);
      if (permiso !== 200) {
        res.status(permiso).json({ error: "No tienes permiso para ver los pedidos." });
        return;
      }

      // Solo los cobrados. Los demás son compras que alguien dejó a medias en
      // el paso del pago: no hay nada que enviar.
      const snap = await db().collection("orders")
        .where("pagado", "!=", null)
        .orderBy("pagado", "desc")
        .limit(MAXIMO)
        .get();

      res.json({ pedidos: snap.docs.map((d) => pedidoParaPanel(d.id, d.data())) });
    } catch (error) {
      console.error("No se pudieron leer los pedidos", error);
      res.status(500).json({ error: "No se han podido cargar los pedidos." });
    }
  },
);
