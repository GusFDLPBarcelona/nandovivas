import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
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

export const createPaymentIntent = onRequest(
  { secrets: [claveStripe], invoker: "public" },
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
        res.status(400).json({ error: "El carrito está vacío." });
        return;
      }
      if (!pais) {
        res.status(400).json({ error: "Falta el país de envío." });
        return;
      }

      // ── Precios reales, leídos de Firestore ─────────────────────────────
      let subtotalCentimos = 0;
      const lineas: { nombre: string; cantidad: number; centimos: number }[] = [];

      for (const item of items) {
        const cantidad = Math.floor(Number(item.quantity) || 0);
        if (cantidad < 1) {
          res.status(400).json({ error: "Cantidad no válida." });
          return;
        }

        const snap = await db().collection("products").doc(String(item.productId)).get();
        if (!snap.exists) {
          res.status(400).json({ error: "Un producto del carrito ya no existe." });
          return;
        }

        const producto = snap.data() as any;
        const disponible = stockDisponible(producto, item.size, item.color);
        if (disponible < cantidad) {
          res.status(409).json({
            error: "Sin stock suficiente de " + producto.name + ".",
            productId: item.productId,
            disponible,
          });
          return;
        }

        const precioCentimos = Math.round(Number(producto.price) * 100);
        if (!Number.isFinite(precioCentimos) || precioCentimos <= 0) {
          res.status(500).json({ error: "Precio no válido en " + producto.name + "." });
          return;
        }

        subtotalCentimos += precioCentimos * cantidad;
        lineas.push({ nombre: producto.name, cantidad, centimos: precioCentimos * cantidad });
      }

      // ── Envío, según zona y servicio ────────────────────────────────────
      const ajustes = await db().collection("settings").doc("shipping").get();
      const zonas: ZonaEnvio[] = (ajustes.data() as any)?.zonas ?? [];
      if (!zonas.length) {
        res.status(500).json({ error: "No hay tarifas de envío configuradas." });
        return;
      }

      const zona = resolverZona(zonas, pais, codigoPostal);
      if (!zona) {
        res.status(400).json({ error: "No se realizan envíos a ese destino." });
        return;
      }

      const servicio = zona.servicios.find((s) => s.id === servicioPedido) ?? zona.servicios[0];
      if (!servicio) {
        res.status(500).json({ error: "La zona no tiene servicios de envío." });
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

      // ── Intento de pago ─────────────────────────────────────────────────
      const stripe = new Stripe(claveStripe.value());
      const intento = await stripe.paymentIntents.create({
        amount: totalCentimos,
        currency: "eur",
        automatic_payment_methods: { enabled: true },
        // Queda guardado en Stripe: servirá para conciliar el pedido cuando
        // llegue el webhook, sin volver a fiarnos del navegador.
        metadata: {
          items: JSON.stringify(items).slice(0, 500),
          zonaEnvio: zona.id,
          servicioEnvio: servicio.id,
        },
      });

      res.status(200).json({
        clientSecret: intento.client_secret,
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
      res.status(500).json({ error: "No se pudo iniciar el pago." });
    }
  }
);
