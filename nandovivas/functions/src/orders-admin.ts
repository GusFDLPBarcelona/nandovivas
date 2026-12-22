import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { enviarAvisoCorreccion, enviarAvisoEnvio } from "./email";
import { randomUUID } from "node:crypto";
import { aplicarNotas, leerCambio, notasGuardadas, pedidoParaPanel, tokenDeCabecera } from "./pedido";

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
 * (se sabe, y no tiene permiso). Con el 200 va también su correo, que firma
 * las notas que escriba: sale del token, así que el panel no lo puede inventar.
 *
 * El token lo firma Firebase al iniciar sesión, así que no se puede inventar.
 * La lista es la misma colección `admins` que usan las reglas y el guardia.
 */
async function comprobarAdmin(cabecera: unknown): Promise<{ codigo: 200 | 401 | 403; autor: string }> {
  const token = tokenDeCabecera(cabecera);
  if (!token) return { codigo: 401, autor: "" };

  const base = db(); // Deja Firebase iniciado antes de usar getAuth().
  let uid: string;
  let autor: string;
  try {
    const decodificado = await getAuth().verifyIdToken(token);
    uid = decodificado.uid;
    autor = decodificado.email ?? uid;
  } catch {
    return { codigo: 401, autor: "" };
  }
  return { codigo: (await base.collection("admins").doc(uid).get()).exists ? 200 : 403, autor };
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
      if (permiso.codigo !== 200) {
        res.status(permiso.codigo).json({ error: "No tienes permiso para ver los pedidos." });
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

const usuarioCorreo = defineSecret("GMAIL_USER");
const claveCorreo = defineSecret("GMAIL_APP_PASSWORD");

/**
 * Cambia un pedido: guarda el seguimiento, añade, borra o marca una nota, anota que se imprimió la
 * etiqueta, lo marca como enviado y avisa al cliente por correo, o deshace un
 * envío (con o sin correo de corrección, según decida quien lo deshace).
 */
export const updateOrder = onRequest(
  { region: "europe-west1", invoker: "public", secrets: [usuarioCorreo, claveCorreo] },
  async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.set("Cache-Control", "no-store");

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }
    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    try {
      const permiso = await comprobarAdmin(req.headers.authorization);
      if (permiso.codigo !== 200) {
        res.status(permiso.codigo).json({ error: "No tienes permiso para cambiar los pedidos." });
        return;
      }

      const cambio = leerCambio(req.body);
      if (!cambio) {
        res.status(400).json({ error: "Los datos del pedido no son válidos." });
        return;
      }

      const ref = db().collection("orders").doc(cambio.id);

      // En una transacción por el doble clic: si llegan dos peticiones de envío
      // a la vez, solo la primera lo marca y solo sale un correo.
      const problema = await db().runTransaction(async (tx) => {
        const pedido = (await tx.get(ref)).data();
        if (!pedido) return { codigo: 404, error: "Ese pedido no existe." };
        if (!pedido.pagado) return { codigo: 409, error: "Ese pedido no está pagado." };
        if (cambio.enviar && pedido.estado === "enviado") {
          return { codigo: 409, error: "Ese pedido ya estaba marcado como enviado. Pulsa «Actualizar»." };
        }
        if (cambio.deshacer && pedido.estado !== "enviado") {
          return { codigo: 409, error: "Ese pedido no estaba marcado como enviado. Pulsa «Actualizar»." };
        }
        // Las notas se cambian aquí dentro: dos personas añadiendo a la vez no
        // se pisan, y el límite se comprueba contra lo que hay de verdad.
        let notas: ReturnType<typeof notasGuardadas> | null = null;
        if (cambio.notaNueva !== undefined || cambio.notaBorrar !== undefined || cambio.notaEstrella !== undefined) {
          const resultado = aplicarNotas(notasGuardadas(pedido), cambio, permiso.autor, new Date(), randomUUID());
          if ("codigo" in resultado) return resultado;
          notas = resultado.notas;
        }
        tx.update(ref, {
          ...(cambio.seguimiento !== undefined ? { seguimiento: cambio.seguimiento || null } : {}),
          // El campo `nota` de antes, si lo había, ya viaja dentro de la lista.
          ...(notas ? { notas, nota: FieldValue.delete() } : {}),
          ...(cambio.visto ? { visto: true } : {}),
          // Cuenta la primera: reimprimir no cambia cuándo se empezó.
          ...(cambio.etiqueta ? { etiquetaImpresa: pedido.etiquetaImpresa ?? FieldValue.serverTimestamp() } : {}),
          ...(cambio.enviar
            ? { estado: "enviado", enviado: FieldValue.serverTimestamp(), correccionEnviada: FieldValue.delete() }
            : {}),
          // Vuelve a «pagado»: la etiqueta sigue impresa, así que se ve «En
          // preparación». El seguimiento no se toca.
          ...(cambio.deshacer
            ? {
              estado: "pagado",
              enviado: FieldValue.delete(),
              avisoEnviado: FieldValue.delete(),
              correccionEnviada: FieldValue.delete(),
            }
            : {}),
        });
        return null;
      });
      if (problema) {
        res.status(problema.codigo).json({ error: problema.error });
        return;
      }

      if (cambio.enviar) {
        const pedido = (await ref.get()).data();
        const avisado = await enviarAvisoEnvio(usuarioCorreo.value(), claveCorreo.value(), cambio.id, pedido);
        // Si falla la anotación no se corta nada: el pedido ya está marcado.
        await ref.update({ avisoEnviado: avisado })
          .catch((e) => console.error("No se pudo anotar avisoEnviado", cambio.id, e));
      }

      if (cambio.deshacer && cambio.avisar) {
        const pedido = (await ref.get()).data();
        const avisado = await enviarAvisoCorreccion(usuarioCorreo.value(), claveCorreo.value(), cambio.id, pedido);
        // Anotado para que el panel avise si no salió: un fallo mudo aquí
        // dejaría al cliente esperando un paquete que no ha salido.
        await ref.update({ correccionEnviada: avisado })
          .catch((e) => console.error("No se pudo anotar correccionEnviada", cambio.id, e));
      }

      const guardado = await ref.get();
      res.json({ pedido: pedidoParaPanel(guardado.id, guardado.data()) });
    } catch (error) {
      console.error("No se pudo guardar el pedido", error);
      res.status(500).json({ error: "No se ha podido guardar. Pulsa «Actualizar» para ver cómo ha quedado." });
    }
  },
);
