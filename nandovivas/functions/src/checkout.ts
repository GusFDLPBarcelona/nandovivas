import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import Stripe from "stripe";

/**
 * Cobro con Stripe — creación del intento de pago.
 *
 * Regla de oro: el navegador manda QUÉ se compra, nunca CUÁNTO cuesta. Los
 * precios se leen aquí, de Firestore. Si nos fiáramos del importe que llega en
 * la petición, cualquiera podría editarla y pagar un euro por un producto de
 * cuarenta.
 *
 * Todo el dinero se maneja en céntimos y con números enteros: los decimales en
 * coma flotante acumulan errores (0.1 + 0.2 no es exactamente 0.3 en ningún
 * lenguaje), y además es el formato que espera Stripe.
 */

const claveStripe = defineSecret("STRIPE_SECRET_KEY");

/**
 * Conexión con Firestore, creada la primera vez que se usa y reutilizada después.
 *
 * Es importante que NO se conecte al cargar el archivo: antes de desplegar,
 * Firebase carga el código para averiguar qué funciones contiene, y ese análisis
 * tiene un límite de diez segundos. Si la conexión se abriera ahí, el despliegue
 * fallaría con "Cannot determine backend specification".
 */
let firestore: FirebaseFirestore.Firestore | null = null;
function db(): FirebaseFirestore.Firestore {
  if (!firestore) {
    if (!getApps().length) initializeApp();
    firestore = getFirestore();
  }
  return firestore;
}

interface ItemPedido {
  productId: string;
  size?: string;
  color?: string;
  quantity: number;
}

/** Datos de quien compra y adónde va el paquete. */
interface DatosEnvio {
  nombre: string;
  email: string;
  telefono: string;
  linea1: string;
  linea2: string;
  ciudad: string;
  codigoPostal: string;
  pais: string;
}

interface ServicioEnvio {
  id: string;
  nombre: string;
  precio: number; // en euros, tal como lo escribe Nando en el admin
  plazo?: string;
}

interface ZonaEnvio {
  id: string;
  nombre: string;
  paises: string[]; // códigos ISO ("ES", "FR"...) o ["*"] para el resto del mundo
  cpPrefijos?: string[]; // opcional: separa Canarias, Baleares, Ceuta y Melilla, que también son "ES"
  gratisDesde?: number | null; // importe de pedido a partir del cual el envío no se cobra
  servicios: ServicioEnvio[];
}

/**
 * Unidades disponibles de la combinación exacta pedida. Refleja la misma lógica
 * que la ficha de producto, pero aquí es la que manda: el cliente no puede
 * falsearla.
 */
function stockDisponible(producto: any, size?: string, color?: string): number {
  if (producto.outOfStock === true) return 0;
  if (!producto.hasColors && !producto.hasSizes) return producto.stock ?? 0;
  if (producto.hasSizes && !producto.hasColors) {
    return (producto.sizes ?? []).find((s: any) => s.label === size)?.stock ?? 0;
  }
  if (producto.hasColors && !producto.hasSizes) {
    return (producto.colors ?? []).find((c: any) => c.name === color)?.stock ?? 0;
  }
  const col = (producto.colors ?? []).find((c: any) => c.name === color);
  return (col?.sizes ?? []).find((s: any) => s.label === size)?.stock ?? 0;
}

/**
 * Elige la zona de envío que corresponde al destino. Las zonas con prefijos de
 * código postal se comprueban primero, por ser las más específicas.
 */
function resolverZona(zonas: ZonaEnvio[], pais: string, codigoPostal: string): ZonaEnvio | null {
  const paisNormalizado = (pais || "").toUpperCase();
  const cp = (codigoPostal || "").replace(/\s/g, "");

  const conPrefijo = zonas.filter((z) => z.cpPrefijos?.length);
  const sinPrefijo = zonas.filter((z) => !z.cpPrefijos?.length);

  for (const zona of conPrefijo) {
    if (!zona.paises.includes(paisNormalizado)) continue;
    if (zona.cpPrefijos!.some((p) => cp.startsWith(p))) return zona;
  }
  for (const zona of sinPrefijo) {
    if (zona.paises.includes(paisNormalizado)) return zona;
  }
  return sinPrefijo.find((z) => z.paises.includes("*")) ?? null;
}

/**
 * Normaliza un texto que llega del navegador: lo convierte a cadena, le quita
 * los espacios de los extremos y lo recorta.
 *
 * El recorte no es manía: esta función es pública, y sin un límite cualquiera
 * podría mandar un "nombre" de diez megas y llenarnos la base de datos.
 */
function texto(valor: unknown, maximo: number): string {
  return String(valor ?? "").trim().slice(0, maximo);
}

/**
 * Número de pedido legible, del estilo NV-1001.
 *
 * Va dentro de una transacción porque el contador se lee y se escribe: si dos
 * personas compraran a la vez, ambas leerían el mismo valor y se llevarían el
 * mismo número. La transacción hace que la segunda vuelva a intentarlo.
 *
 * Empieza en 1001 y no en 1 a propósito: un número que arranca en 1 le cuenta a
 * cada cliente cuántas ventas lleva la tienda.
 */
async function siguienteNumeroPedido(): Promise<string> {
  const ref = db().collection("settings").doc("counters");
  const numero = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const actual = Number((snap.data() as any)?.pedidos ?? 1000);
    const siguiente = (Number.isFinite(actual) ? actual : 1000) + 1;
    tx.set(ref, { pedidos: siguiente }, { merge: true });
    return siguiente;
  });
  return "NV-" + numero;
}

interface PedidoPrevio {
  ref: FirebaseFirestore.DocumentReference;
  numero: string;
  paymentIntentId: string | null;
  creado: FirebaseFirestore.Timestamp | null;
}

/**
 * Recupera el pedido de un intento anterior, si lo hay y todavía se puede tocar.
 *
 * Existe para que una sola compra sea un solo pedido: quien vuelve atrás a
 * corregir la dirección y pulsa otra vez no debería generar un pedido nuevo con
 * otro número cada vez.
 *
 * Devuelve "cerrado" si ese pedido ya dejó de estar pendiente. En ese caso no se
 * toca nada: un pedido cobrado es un registro de algo que pasó de verdad, y
 * reescribirlo lo separaría de lo que Stripe tiene guardado.
 */
async function pedidoReutilizable(orderId: string): Promise<PedidoPrevio | "cerrado" | null> {
  if (!orderId) return null;

  const ref = db().collection("orders").doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  if (snap.get("estado") !== "pendiente") return "cerrado";

  return {
    ref,
    numero: String(snap.get("numero") ?? ""),
    paymentIntentId: snap.get("stripe.paymentIntentId") ?? null,
    creado: snap.get("creado") ?? null,
  };
}

export const createPaymentIntent = onRequest(
  {
    // En Europa, pegada a la base de datos.
    //
    // Firestore está en `eur3` (Bélgica y Países Bajos). Esta función hace cinco
    // o seis consultas seguidas —el producto de cada línea, las tarifas, el
    // contador, escribir el pedido y actualizarlo—, así que desde Estados Unidos
    // cada compra cruzaba el Atlántico media docena de veces.
    //
    // Se elige Bélgica y no Madrid a propósito: entre el cliente y la función
    // hay UN viaje, pero entre la función y Firestore hay seis. Compensa mucho
    // más pegarla a la base de datos que acercarla al comprador.
    //
    // De paso, los datos personales del comprador dejan de procesarse fuera de
    // la UE.
    region: "europe-west1",
    secrets: [claveStripe],
    invoker: "public",
  },
  async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }

    try {
      let body = req.body;
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          body = {};
        }
      }

      const items: ItemPedido[] = Array.isArray(body?.items) ? body.items : [];
      const pais: string = body?.country ?? "";
      const codigoPostal: string = body?.postalCode ?? "";
      const servicioPedido: string = body?.shippingServiceId ?? "";

      if (!items.length) {
        res.status(400).json({ error: "Your cart is empty." });
        return;
      }
      if (!pais) {
        res.status(400).json({ error: "Please choose a shipping country." });
        return;
      }

      // ── Datos del comprador ─────────────────────────────────────────────
      //
      // El formulario del navegador ya los valida, pero esta función es pública:
      // cualquiera puede llamarla saltándose el formulario. Una validación que
      // solo vive en el navegador es decorativa.
      //
      // El país y el código postal no se repiten aquí: se toman de los campos
      // que ya llegaban arriba, para que no puedan contradecirse entre sí.
      const cliente = body?.customer ?? {};
      const direccion = body?.address ?? {};
      const datos: DatosEnvio = {
        nombre: texto(cliente.name, 120),
        email: texto(cliente.email, 160),
        telefono: texto(cliente.phone, 40),
        linea1: texto(direccion.line1, 200),
        linea2: texto(direccion.line2, 200),
        ciudad: texto(direccion.city, 120),
        codigoPostal: texto(codigoPostal, 20),
        pais: pais.toUpperCase(),
      };

      // Los nombres de los campos van en inglés porque este mensaje acaba en
      // pantalla, y la tienda está en inglés.
      const faltan: string[] = [];
      if (!datos.nombre) faltan.push("name");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email)) faltan.push("email");
      if (!datos.linea1) faltan.push("address");
      if (!datos.ciudad) faltan.push("city");
      if (!datos.codigoPostal) faltan.push("postal code");
      if (faltan.length) {
        res.status(400).json({ error: "Please complete: " + faltan.join(", ") + "." });
        return;
      }

      // ── Precios reales, leídos de Firestore ─────────────────────────────
      let subtotalCentimos = 0;
      // Guardan la combinación exacta (producto + talla + color) porque el
      // webhook tendrá que descontar stock de esa combinación, no del producto
      // en general. El precio unitario queda congelado aquí: es lo que se cobró,
      // y debe seguir siéndolo aunque Nando cambie la tarifa mañana.
      const lineas: {
        productId: string;
        nombre: string;
        size: string;
        color: string;
        cantidad: number;
        precioUnitarioCentimos: number;
        centimos: number;
      }[] = [];

      // Dos líneas con el mismo producto, talla y color son la MISMA combinación
      // y hay que sumarlas antes de mirar el stock.
      //
      // Comprobándolas por separado, un carrito con la pieza repetida pasaría
      // dos veces el mismo control — "¿queda una? sí", dicho dos veces — y una
      // pieza única acabaría vendida a dos personas. El carrito del navegador ya
      // las agrupa, pero esta función es pública y no puede apoyarse en eso.
      const agrupados = new Map<string, ItemPedido>();
      for (const item of items) {
        const cantidad = Math.floor(Number(item.quantity) || 0);
        if (cantidad < 1) {
          res.status(400).json({ error: "Invalid quantity." });
          return;
        }
        const clave = `${item.productId}|${item.size ?? ""}|${item.color ?? ""}`;
        const previo = agrupados.get(clave);
        if (previo) {
          previo.quantity += cantidad;
        } else {
          agrupados.set(clave, {
            productId: String(item.productId),
            size: item.size,
            color: item.color,
            quantity: cantidad,
          });
        }
      }

      // Tope de cortesía: ningún carrito real tiene cincuenta combinaciones
      // distintas, y cada una cuesta una lectura de Firestore.
      if (agrupados.size > 50) {
        res.status(400).json({ error: "Your cart has too many different items." });
        return;
      }

      for (const item of agrupados.values()) {
        const cantidad = item.quantity;

        const snap = await db().collection("products").doc(String(item.productId)).get();
        if (!snap.exists) {
          res.status(400).json({ error: "One of the items in your cart is no longer available." });
          return;
        }

        const producto = snap.data() as any;
        const disponible = stockDisponible(producto, item.size, item.color);
        if (disponible < cantidad) {
          res.status(409).json({
            error: "Not enough stock for " + producto.name + ".",
            productId: item.productId,
            disponible,
          });
          return;
        }

        const precioCentimos = Math.round(Number(producto.price) * 100);
        if (!Number.isFinite(precioCentimos) || precioCentimos <= 0) {
          res.status(500).json({ error: "There's a problem with the price of " + producto.name + ". Please contact us." });
          return;
        }

        subtotalCentimos += precioCentimos * cantidad;
        lineas.push({
          productId: String(item.productId),
          nombre: producto.name,
          size: item.size ?? "",
          color: item.color ?? "",
          cantidad,
          precioUnitarioCentimos: precioCentimos,
          centimos: precioCentimos * cantidad,
        });
      }

      // ── Envío, según zona y servicio ────────────────────────────────────
      const ajustes = await db().collection("settings").doc("shipping").get();
      const zonas: ZonaEnvio[] = (ajustes.data() as any)?.zonas ?? [];
      if (!zonas.length) {
        res.status(500).json({ error: "Shipping isn't available right now. Please contact us." });
        return;
      }

      const zona = resolverZona(zonas, pais, codigoPostal);
      if (!zona) {
        res.status(400).json({ error: "We don't ship to that destination." });
        return;
      }

      // El envío lo elige el cliente, siempre, y el servidor no se lo inventa
      // nunca — ni siquiera cuando la zona tiene una sola opción.
      //
      // No es celo: un envío puesto por defecto es inauditable. Si mañana se
      // discute el importe, con la elección registrada se sabe qué escogió el
      // cliente; con un defecto silencioso nadie puede distinguir si lo eligió
      // él o lo eligió el sistema por él. Y un defecto siempre se puede acabar
      // inclinando hacia la opción más cara.
      if (!servicioPedido) {
        res.status(400).json({ error: "Please choose a shipping method." });
        return;
      }
      const servicio = zona.servicios.find((s) => s.id === servicioPedido);
      if (!servicio) {
        res.status(400).json({ error: "That shipping option isn't available for your destination." });
        return;
      }

      // Envío gratis a partir de cierto importe, si la zona lo tiene configurado.
      // Se compara contra el subtotal de productos, nunca contra el total: si no,
      // el propio coste del envío ayudaría a alcanzar el umbral.
      const gratisDesdeCentimos =
        zona.gratisDesde != null ? Math.round(Number(zona.gratisDesde) * 100) : null;
      const envioGratis = gratisDesdeCentimos !== null && subtotalCentimos >= gratisDesdeCentimos;

      const envioCentimos = envioGratis ? 0 : Math.round(Number(servicio.precio) * 100);
      const totalCentimos = subtotalCentimos + envioCentimos;

      // ── El pedido, antes que el cobro ───────────────────────────────────
      //
      // Se escribe primero a propósito. Si fuera al revés y fallase la escritura,
      // quedaría un cobro en Stripe apuntando a un pedido que no existe, y nadie
      // sabría qué enviar ni adónde. En este orden, si falla Stripe queda un
      // pedido "pendiente" sin pago asociado — que es exactamente lo que esa
      // palabra significa. Cuando algo tiene que fallar, que falle del lado
      // recuperable.
      //
      // Nace "pendiente" y solo el webhook podrá pasarlo a "pagado": el navegador
      // puede cerrarse justo después de pagar, así que no es fuente fiable.
      //
      // Si el navegador devuelve el orderId de un intento anterior (volvió atrás
      // a corregir la dirección y pulsó de nuevo), se reutiliza ese pedido en vez
      // de crear otro. Así una sola compra es un solo pedido, con un solo número,
      // aunque el cliente dude tres veces antes de pagar.
      const previo = await pedidoReutilizable(texto(body?.orderId, 60));
      if (previo === "cerrado") {
        res.status(409).json({ error: "This order has already been paid." });
        return;
      }

      const pedidoRef = previo?.ref ?? db().collection("orders").doc();
      const numeroPedido = previo?.numero || (await siguienteNumeroPedido());

      // `set` sin merge: el pedido se reescribe entero con los datos de este
      // intento, porque desde el anterior puede haber cambiado cualquier cosa
      // (dirección, envío, carrito). Lo único que sobrevive es la fecha de
      // creación: interesa cuándo empezó a comprar, no cuándo rectificó.
      await pedidoRef.set({
        numero: numeroPedido,
        estado: "pendiente",
        creado: previo?.creado ?? FieldValue.serverTimestamp(),
        pagado: null,
        enviado: null,
        cliente: {
          nombre: datos.nombre,
          email: datos.email,
          telefono: datos.telefono,
        },
        direccion: {
          linea1: datos.linea1,
          linea2: datos.linea2,
          ciudad: datos.ciudad,
          codigoPostal: datos.codigoPostal,
          pais: datos.pais,
        },
        lineas,
        envio: {
          zonaId: zona.id,
          zonaNombre: zona.nombre,
          servicioId: servicio.id,
          servicioNombre: servicio.nombre,
          plazo: servicio.plazo ?? "",
          centimos: envioCentimos,
          gratis: envioGratis,
        },
        totales: { subtotalCentimos, envioCentimos, totalCentimos },
        stripe: { paymentIntentId: null },
        // Los rellena Nando desde el admin cuando prepara el paquete.
        seguimiento: null,
        // Independiente del estado: un pedido puede estar enviado Y tener una
        // incidencia abierta. De hecho es el caso más frecuente, porque los
        // problemas aparecen cuando el paquete ya va de camino.
        incidencia: null,
        // Marca de idempotencia. Stripe reintenta los avisos del webhook, así
        // que sin esto el stock se descontaría varias veces por una sola venta.
        stockDescontado: false,
      });

      // ── Intento de pago ─────────────────────────────────────────────────
      const stripe = new Stripe(claveStripe.value());

      // Para que la dirección aparezca junto al cobro en el panel de Stripe, y
      // Nando pueda consultarla también desde allí.
      const envioStripe: Stripe.PaymentIntentCreateParams.Shipping = {
        name: datos.nombre,
        phone: datos.telefono || undefined,
        address: {
          line1: datos.linea1,
          line2: datos.linea2 || undefined,
          city: datos.ciudad,
          postal_code: datos.codigoPostal,
          country: datos.pais,
        },
      };

      // Solo el identificador del pedido. Stripe limita cada valor de metadata a
      // 500 caracteres, así que meter aquí el carrito entero significaba que un
      // pedido de varias líneas llegaba al webhook con el JSON cortado por la
      // mitad — y el corte no se notaba hasta después de haber cobrado.
      const etiquetas = { orderId: pedidoRef.id, numero: numeroPedido };

      let intento: Stripe.PaymentIntent | null = null;

      // Si este pedido ya tenía un cobro empezado, se actualiza en vez de crear
      // otro: así no quedan intentos sueltos por cada rectificación, y el importe
      // se ajusta a lo que el cliente acaba de elegir.
      if (previo?.paymentIntentId) {
        try {
          const actual = await stripe.paymentIntents.retrieve(previo.paymentIntentId);
          // Comprobación de seguridad, no de comodidad: entre la lectura del
          // pedido y este momento el cliente ha podido pagar de verdad. Crear
          // otro intento aquí sería cobrarle dos veces.
          if (actual.status === "succeeded" || actual.status === "processing") {
            res.status(409).json({ error: "This order has already been paid." });
            return;
          }
          if (actual.status !== "canceled") {
            intento = await stripe.paymentIntents.update(previo.paymentIntentId, {
              amount: totalCentimos,
              receipt_email: datos.email,
              shipping: envioStripe,
              metadata: etiquetas,
            });
          }
        } catch {
          // El intento ya no existe, o se regeneraron las claves de Stripe y
          // pertenece a la cuenta anterior. Se crea uno nuevo, abajo.
        }
      }

      if (!intento) {
        intento = await stripe.paymentIntents.create({
          amount: totalCentimos,
          currency: "eur",
          automatic_payment_methods: { enabled: true },
          receipt_email: datos.email,
          shipping: envioStripe,
          metadata: etiquetas,
        });
      }

      await pedidoRef.update({ "stripe.paymentIntentId": intento.id });

      res.status(200).json({
        clientSecret: intento.client_secret,
        orderId: pedidoRef.id,
        numero: numeroPedido,
        // El desglose se devuelve solo para mostrarlo. El importe que se cobra
        // es el que quedó fijado arriba, no lo que el navegador haga con esto.
        desglose: {
          lineas,
          subtotalCentimos,
          envioCentimos,
          envioGratis,
          totalCentimos,
          zona: { id: zona.id, nombre: zona.nombre },
          servicio: { id: servicio.id, nombre: servicio.nombre, plazo: servicio.plazo ?? "" },
        },
      });
    } catch (error) {
      console.error("createPaymentIntent falló:", error);
      res.status(500).json({ error: "We couldn't start the payment. Please try again." });
    }
  }
);
