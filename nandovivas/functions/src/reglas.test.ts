// Tests de las reglas del cobro. Usan el sistema de tests que trae Node
// (node:test), sin instalar nada: `npm test` dentro de functions/.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ServicioEnvio,
  ZonaEnvio,
  agruparItems,
  calcularEnvio,
  precioEnCentimos,
  resolverZona,
  stockDisponible,
  texto,
} from "./reglas";

const servicio = (precio: number): ServicioEnvio => ({ id: "correos", nombre: "Correos", precio });
const zona = (id: string, paises: string[], extra: Partial<ZonaEnvio> = {}): ZonaEnvio => ({
  id,
  nombre: id,
  paises,
  servicios: [servicio(5.5)],
  ...extra,
});

describe("precioEnCentimos", () => {
  it("pasa los euros a céntimos enteros", () => {
    assert.equal(precioEnCentimos(25), 2500);
    assert.equal(precioEnCentimos("15"), 1500);
  });

  it("redondea bien los decimales que JavaScript no sabe representar", () => {
    // 19.99 * 100 da 1998.9999999999998: sin redondear se cobraría un céntimo menos.
    assert.equal(precioEnCentimos(19.99), 1999);
  });

  it("rechaza un precio vacío, a cero, negativo o que no es un número", () => {
    for (const malo of [undefined, null, "", 0, -5, "gratis"]) {
      assert.equal(precioEnCentimos(malo), null, `debería rechazar ${String(malo)}`);
    }
  });
});

describe("agruparItems", () => {
  it("suma dos líneas de la misma pieza: así el stock se mira una vez, con la cantidad total", () => {
    const grupos = agruparItems([
      { productId: "print-unico", quantity: 1 },
      { productId: "print-unico", quantity: 1 },
    ]);

    assert.equal(grupos?.size, 1);
    assert.equal([...grupos!.values()][0].quantity, 2);
  });

  it("deja separadas las tallas y los colores distintos", () => {
    const grupos = agruparItems([
      { productId: "camiseta", size: "M", color: "Negro", quantity: 1 },
      { productId: "camiseta", size: "L", color: "Negro", quantity: 1 },
      { productId: "camiseta", size: "M", color: "Rosa", quantity: 1 },
    ]);

    assert.equal(grupos?.size, 3);
  });

  it("rechaza el carrito entero si una cantidad es cero, negativa o no es un número", () => {
    for (const quantity of [0, -1, NaN, "dos" as unknown as number]) {
      assert.equal(agruparItems([{ productId: "p", quantity }]), null);
    }
  });

  it("quita los decimales de la cantidad: no se venden medias camisetas", () => {
    assert.equal([...agruparItems([{ productId: "p", quantity: 1.7 }])!.values()][0].quantity, 1);
  });
});

describe("stockDisponible", () => {
  it("sin tallas ni colores, mira el stock del producto", () => {
    assert.equal(stockDisponible({ stock: 3 }), 3);
  });

  it("con tallas, mira la talla pedida", () => {
    const p = { hasSizes: true, sizes: [{ label: "M", stock: 2 }, { label: "L", stock: 0 }] };
    assert.equal(stockDisponible(p, "M"), 2);
    assert.equal(stockDisponible(p, "L"), 0);
  });

  it("con colores, mira el color pedido", () => {
    const p = { hasColors: true, colors: [{ name: "Rosa", stock: 1 }] };
    assert.equal(stockDisponible(p, undefined, "Rosa"), 1);
  });

  it("con colores y tallas, mira la talla dentro del color", () => {
    const p = {
      hasColors: true,
      hasSizes: true,
      colors: [
        { name: "Negro", sizes: [{ label: "M", stock: 0 }] },
        { name: "Rosa", sizes: [{ label: "M", stock: 4 }] },
      ],
    };
    assert.equal(stockDisponible(p, "M", "Rosa"), 4);
    assert.equal(stockDisponible(p, "M", "Negro"), 0);
  });

  it("una talla o un color que no existe tiene stock cero", () => {
    const p = { hasSizes: true, sizes: [{ label: "M", stock: 2 }] };
    assert.equal(stockDisponible(p, "XXL"), 0);
  });

  it("el interruptor manual de agotado manda aunque quede stock", () => {
    assert.equal(stockDisponible({ stock: 3, outOfStock: true }), 0);
  });
});

describe("resolverZona", () => {
  const zonas = [
    zona("espana", ["ES"]),
    zona("canarias", ["ES"], { cpPrefijos: ["35", "38"] }),
    zona("mundo", ["*"]),
  ];

  it("un código postal de Canarias gana a la zona España", () => {
    assert.equal(resolverZona(zonas, "ES", "35 001")?.id, "canarias");
    assert.equal(resolverZona(zonas, "ES", "08001")?.id, "espana");
  });

  it("Argentina va al resto del mundo", () => {
    assert.equal(resolverZona(zonas, "ar", "")?.id, "mundo");
  });

  it("sin comodín, un país no listado no tiene envío", () => {
    assert.equal(resolverZona([zona("espana", ["ES"])], "AR", ""), null);
  });

  it("con dos comodines gana el primero: el fallo de noviembre de 2026", () => {
    const mal = [zona("espana", ["ES", "*"]), zona("mundo", ["*"])];
    assert.equal(resolverZona(mal, "AR", "")?.id, "espana");
  });
});

describe("calcularEnvio", () => {
  const espana = zona("espana", ["ES"], { gratisDesde: 70 });

  it("cobra el servicio elegido por debajo del umbral", () => {
    assert.deepEqual(calcularEnvio(3500, espana, servicio(5.5)), { centimos: 550, gratis: false });
  });

  it("es gratis al llegar justo al umbral", () => {
    assert.deepEqual(calcularEnvio(7000, espana, servicio(5.5)), { centimos: 0, gratis: true });
  });

  it("mira el subtotal, no el total: el propio envío no ayuda a llegar", () => {
    // 65 € de productos + 5,50 € de envío son 70,50 €, pero los productos no llegan a 70.
    assert.deepEqual(calcularEnvio(6500, espana, servicio(5.5)), { centimos: 550, gratis: false });
  });

  it("una zona sin umbral no regala nunca el envío", () => {
    const mundo = zona("mundo", ["*"], { gratisDesde: null });
    assert.deepEqual(calcularEnvio(999999, mundo, servicio(25)), { centimos: 2500, gratis: false });
  });
});

describe("los pedidos de prueba de septiembre de 2026, de punta a punta", () => {
  // Los dos pedidos reales que se hicieron con la tarjeta de prueba de Stripe
  // cuando se montó el cobro. Sus totales se comprobaron entonces a mano.
  const gorro = { price: 35, stock: 5 };

  function total(cantidad: number, zonaDestino: ZonaEnvio, servicioElegido: ServicioEnvio) {
    const grupos = agruparItems([{ productId: "gorro", quantity: cantidad }])!;
    const item = [...grupos.values()][0];
    assert.ok(stockDisponible(gorro) >= item.quantity, "debería haber stock");
    const subtotal = precioEnCentimos(gorro.price)! * item.quantity;
    const envio = calcularEnvio(subtotal, zonaDestino, servicioElegido);
    return { subtotal, envio: envio.centimos, total: subtotal + envio.centimos };
  }

  it("2 gorros a España: 70 €, envío gratis", () => {
    const espana = zona("espana", ["ES"], { gratisDesde: 70 });
    assert.deepEqual(total(2, espana, servicio(5.5)), { subtotal: 7000, envio: 0, total: 7000 });
  });

  it("1 gorro a Alemania: 35 € + 8 € de envío = 43 €", () => {
    const europa = zona("europa", ["DE"], { gratisDesde: null });
    assert.deepEqual(total(1, europa, servicio(8)), { subtotal: 3500, envio: 800, total: 4300 });
  });
});

describe("texto", () => {
  it("quita los espacios de los extremos", () => {
    assert.equal(texto("  Nando  ", 50), "Nando");
  });

  it("recorta lo que pasa del máximo: nadie llena la base de datos con un nombre de diez megas", () => {
    assert.equal(texto("x".repeat(1000), 100).length, 100);
  });

  it("convierte en texto vacío lo que no llega", () => {
    assert.equal(texto(undefined, 10), "");
    assert.equal(texto(null, 10), "");
  });
});
