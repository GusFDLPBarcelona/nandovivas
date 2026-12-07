/**
 * Las reglas del cobro, sin maquinaria.
 *
 * Todo lo de este archivo son cuentas: reciben datos ya leídos y devuelven un
 * resultado, sin hablar con Firestore ni con Stripe. checkout.ts hace el
 * trabajo con el exterior (leer productos y tarifas, crear el pedido, pedir el
 * cobro) y le pregunta a estas funciones lo que hay que decidir.
 *
 * Viven aparte para poder probarlas sin levantar nada: importar checkout.ts
 * arrastraría Firebase, Stripe y la clave secreta. Sus tests están en
 * reglas.test.ts.
 *
 * resolverZona tiene una copia en el navegador (src/app/shared/zonas-envio.ts)
 * para enseñar el precio. La que manda es esta: si cambia una, cambiar la otra.
 */

export interface ItemPedido {
  productId: string;
  size?: string;
  color?: string;
  quantity: number;
}

export interface ServicioEnvio {
  id: string;
  nombre: string;
  precio: number; // en euros, tal como lo escribe Nando en el admin
  plazo?: string;
}

export interface ZonaEnvio {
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
export function stockDisponible(producto: any, size?: string, color?: string): number {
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
export function resolverZona(zonas: ZonaEnvio[], pais: string, codigoPostal: string): ZonaEnvio | null {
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
export function texto(valor: unknown, maximo: number): string {
  return String(valor ?? "").trim().slice(0, maximo);
}

/**
 * Suma las líneas que son la misma combinación (producto + talla + color).
 * Devuelve null si alguna cantidad no es un entero positivo.
 *
 * Hay que agruparlas ANTES de mirar el stock. Comprobándolas por separado, un
 * carrito con la pieza repetida pasaría dos veces el mismo control —«¿queda
 * una? sí», dicho dos veces— y una pieza única acabaría vendida a dos
 * personas. El carrito del navegador ya las agrupa, pero la función de cobro
 * es pública y no puede apoyarse en eso.
 */
export function agruparItems(items: ItemPedido[]): Map<string, ItemPedido> | null {
  const agrupados = new Map<string, ItemPedido>();
  for (const item of items) {
    const cantidad = Math.floor(Number(item.quantity) || 0);
    if (cantidad < 1) return null;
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
  return agrupados;
}

/**
 * El precio de un producto, de euros a céntimos. Devuelve null si no es un
 * precio válido (vacío, texto, cero o negativo): mejor no cobrar que cobrar mal.
 *
 * Todo el cálculo del cobro va en céntimos enteros. En euros con decimales,
 * 0.1 + 0.2 no da 0.3 en JavaScript, y Stripe pide el importe en céntimos.
 */
export function precioEnCentimos(precio: unknown): number | null {
  const centimos = Math.round(Number(precio) * 100);
  if (!Number.isFinite(centimos) || centimos <= 0) return null;
  return centimos;
}

/**
 * Lo que cuesta el envío, con el umbral de envío gratis de la zona.
 *
 * El umbral se compara contra el subtotal de productos, nunca contra el total:
 * si no, el propio coste del envío ayudaría a alcanzarlo.
 */
export function calcularEnvio(
  subtotalCentimos: number,
  zona: ZonaEnvio,
  servicio: ServicioEnvio,
): { centimos: number; gratis: boolean } {
  const gratisDesdeCentimos =
    zona.gratisDesde != null ? Math.round(Number(zona.gratisDesde) * 100) : null;
  const gratis = gratisDesdeCentimos !== null && subtotalCentimos >= gratisDesdeCentimos;
  return { centimos: gratis ? 0 : Math.round(Number(servicio.precio) * 100), gratis };
}
