// Qué campos de un pedido salen del servidor, y hacia quién.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aplicarNotas, leerCambio, MAX_NOTAS, Nota, notasGuardadas, pedidoParaCliente, pedidoParaPanel, tokenDeCabecera } from "./pedido";

const fecha = (iso: string) => ({ toDate: () => new Date(iso) });

const guardado = {
  numero: "NV-1024",
  estado: "pagado",
  pagado: fecha("2026-12-01T10:00:00.000Z"),
  cliente: { nombre: "Laura", email: "laura@example.com", telefono: "600000000" },
  lineas: [{ productId: "abc", nombre: "Gorro", cantidad: 1, centimos: 3500 }],
  stripe: { paymentIntentId: "pi_123" },
  stockDescontado: true,
  incidencia: "nota interna",
  emailEnviado: false,
  avisoEnviado: true,
  nota: "llamar antes de enviar",
  etiquetaImpresa: fecha("2026-12-02T10:00:00.000Z"),
};

describe("pedidoParaCliente", () => {
  it("no deja salir nada interno", () => {
    const salida = JSON.stringify(pedidoParaCliente("id1", guardado));
    for (const interno of ["pi_123", "stockDescontado", "nota interna", "emailEnviado", "avisoEnviado", "llamar antes", "etiquetaImpresa", "abc"]) {
      assert.ok(!salida.includes(interno), `se ha escapado ${interno}`);
    }
  });

  it("convierte las fechas, y deja null la que todavía no existe", () => {
    const pedido = pedidoParaCliente("id1", guardado);
    assert.equal(pedido.pagado, "2026-12-01T10:00:00.000Z");
    assert.equal(pedido.enviado, null);
  });

  it("aguanta un pedido incompleto sin romperse", () => {
    const pedido = pedidoParaCliente("id1", {});
    assert.equal(pedido.estado, "pendiente");
    assert.deepEqual(pedido.lineas, []);
  });
});

describe("pedidoParaPanel", () => {
  it("añade el cobro de Stripe y si salió el correo, pero no el resto de lo interno", () => {
    const pedido = pedidoParaPanel("id1", guardado);
    assert.equal(pedido.pagoId, "pi_123");
    assert.equal(pedido.emailEnviado, false);
    assert.ok(!JSON.stringify(pedido).includes("stockDescontado"));
  });

  it("distingue «no salió» de «no consta»", () => {
    assert.equal(pedidoParaPanel("id1", {}).emailEnviado, null);
  });

  it("sin el campo, el pedido cuenta como sin ver; el cliente nunca lo recibe", () => {
    assert.equal(pedidoParaPanel("id1", {}).visto, false);
    assert.equal(pedidoParaPanel("id1", { visto: true }).visto, true);
    assert.equal(pedidoParaPanel("id1", { visto: "true" }).visto, false);
    assert.ok(!("visto" in pedidoParaCliente("id1", { visto: true })));
  });
});

describe("leerCambio", () => {
  const bueno = { id: "AbC123", seguimiento: " PQ 123 \n", notaNueva: " frágil ", enviar: true };

  it("limpia los espacios sobrantes", () => {
    assert.deepEqual(leerCambio(bueno), { id: "AbC123", seguimiento: "PQ 123", notaNueva: "frágil", etiqueta: false, enviar: true, deshacer: false, visto: false, avisar: false });
  });

  it("lo que no viene no aparece, para no borrarlo sin querer", () => {
    assert.deepEqual(leerCambio({ id: "a", etiqueta: true }), { id: "a", etiqueta: true, enviar: false, deshacer: false, visto: false, avisar: false });
  });

  it("solo marca como enviado si se pide con un true de verdad", () => {
    for (const enviar of [undefined, "true", 1, null]) {
      assert.equal(leerCambio({ ...bueno, enviar })?.enviar, false);
    }
  });

  it("deshacer solo con un true de verdad, y avisar solo cuenta junto a deshacer", () => {
    for (const deshacer of [undefined, "true", 1, null]) {
      assert.equal(leerCambio({ id: "a", deshacer })?.deshacer ?? false, false);
    }
    assert.deepEqual(leerCambio({ id: "a", deshacer: true }), { id: "a", etiqueta: false, enviar: false, deshacer: true, visto: false, avisar: false });
    assert.deepEqual(leerCambio({ id: "a", deshacer: true, visto: false, avisar: true }), { id: "a", etiqueta: false, enviar: false, deshacer: true, visto: false, avisar: true });
    // Sin deshacer, avisar no se arrastra (y solo no basta para ser un cambio).
    assert.equal(leerCambio({ id: "a", avisar: true }), null);
    assert.equal(leerCambio({ id: "a", notaNueva: "x", avisar: true })?.avisar, false);
  });

  it("visto solo cuenta con un true de verdad, y por sí solo ya es un cambio", () => {
    assert.deepEqual(leerCambio({ id: "a", visto: true }), { id: "a", etiqueta: false, enviar: false, deshacer: false, visto: true, avisar: false });
    for (const visto of ["true", 1, null, false]) {
      assert.equal(leerCambio({ id: "a", visto }), null);
    }
  });

  it("enviar y deshacer a la vez se rechaza", () => {
    assert.equal(leerCambio({ id: "a", enviar: true, deshacer: true }), null);
  });

  it("rechaza lo que no tiene la forma esperada", () => {
    for (const malo of [
      undefined,
      {},
      { id: "a" },
      { ...bueno, id: "otra/ruta" },
      { ...bueno, id: "" },
      { ...bueno, seguimiento: 5 },
      { ...bueno, seguimiento: "x".repeat(101) },
      { ...bueno, notaNueva: "x".repeat(501) },
      { ...bueno, notaNueva: "   " },
      { ...bueno, notaNueva: 5 },
      { ...bueno, notaBorrar: "otra/ruta", notaNueva: undefined },
      { id: "a", notaBorrar: "n1", notaNueva: "x" },
      { id: "a", notaEstrella: { id: "n1" } },
      { id: "a", notaEstrella: { id: "n1", importante: "true" } },
      { id: "a", notaEstrella: null },
    ]) {
      assert.equal(leerCambio(malo), null, JSON.stringify(malo)?.slice(0, 60));
    }
  });
});

describe("leerCambio: notas", () => {
  it("añadir, borrar y la estrella cuentan como cambio por sí solos", () => {
    assert.equal(leerCambio({ id: "a", notaNueva: " llamar " })?.notaNueva, "llamar");
    assert.equal(leerCambio({ id: "a", notaBorrar: "n1" })?.notaBorrar, "n1");
    assert.deepEqual(leerCambio({ id: "a", notaEstrella: { id: "n1", importante: true, otro: 1 } })?.notaEstrella, { id: "n1", importante: true });
  });

  it("el campo antiguo `nota` ya no hace nada", () => {
    assert.equal(leerCambio({ id: "a", nota: "x" }), null);
  });
});

const fechaNota = new Date("2026-12-10T09:30:00.000Z");
const nota = (id: string, extra: Partial<Nota> = {}): Nota =>
  ({ id, texto: `texto ${id}`, fecha: fechaNota, autor: "nando@example.com", importante: false, ...extra });

describe("notasGuardadas", () => {
  it("lee la lista nueva, con fechas de Firestore o de JavaScript", () => {
    const notas = notasGuardadas({ notas: [
      { id: "n1", texto: "a", fecha: fecha("2026-12-10T09:30:00.000Z"), autor: "x@y.z", importante: true },
      { id: "n2", texto: "b", fecha: fechaNota, autor: "x@y.z" },
    ] });
    assert.equal(notas[0].fecha?.toISOString(), "2026-12-10T09:30:00.000Z");
    assert.equal(notas[0].importante, true);
    assert.equal(notas[1].importante, false);
    assert.equal(notas[1].fecha?.toISOString(), "2026-12-10T09:30:00.000Z");
  });

  it("la nota del campo antiguo es la primera de la lista, sin fecha ni autor", () => {
    assert.deepEqual(notasGuardadas({ nota: " llamar antes " }), [{ id: "antigua", texto: "llamar antes", fecha: null, autor: "", importante: false }]);
  });

  it("si ya hay lista nueva, el campo antiguo se ignora", () => {
    assert.deepEqual(notasGuardadas({ nota: "vieja", notas: [] }), []);
  });

  it("sin notas, o con basura, sale una lista vacía y no rompe", () => {
    assert.deepEqual(notasGuardadas({}), []);
    assert.deepEqual(notasGuardadas({ nota: "   " }), []);
    assert.deepEqual(notasGuardadas({ notas: [null, { id: "x/y", texto: "a" }, { id: "n1" }] }), []);
  });

  it("al panel las fechas llegan como texto, y la heredada como null", () => {
    const salida = pedidoParaPanel("id1", { notas: [{ id: "n1", texto: "a", fecha: fechaNota, autor: "x@y.z", importante: true }] }).notas;
    assert.deepEqual(salida, [{ id: "n1", texto: "a", fecha: "2026-12-10T09:30:00.000Z", autor: "x@y.z", importante: true }]);
    assert.equal(pedidoParaPanel("id1", { nota: "vieja" }).notas[0].fecha, null);
  });

  it("el cliente nunca recibe las notas", () => {
    const salida = JSON.stringify(pedidoParaCliente("id1", { notas: [{ id: "n1", texto: "secreto" }] }));
    assert.ok(!salida.includes("secreto") && !salida.includes("notas"));
  });
});

describe("aplicarNotas", () => {
  const ahora = new Date("2026-12-23T12:00:00.000Z");

  it("añade al final, con autor, fecha y sin estrella", () => {
    const r = aplicarNotas([nota("n1")], { notaNueva: "nueva" }, "gus@example.com", ahora, "n2");
    assert.ok("notas" in r);
    if ("notas" in r) {
      assert.deepEqual(r.notas.map((n) => n.id), ["n1", "n2"]);
      assert.deepEqual(r.notas[1], { id: "n2", texto: "nueva", fecha: ahora, autor: "gus@example.com", importante: false });
    }
  });

  it(`con ${MAX_NOTAS} notas no admite otra (409), ni siquiera con estrella`, () => {
    const llenas = Array.from({ length: MAX_NOTAS }, (_, i) => nota(`n${i}`, { importante: true }));
    const r = aplicarNotas(llenas, { notaNueva: "otra" }, "a@b.c", ahora, "nx");
    assert.ok("codigo" in r && r.codigo === 409);
  });

  it("borra una nota, también la que tiene estrella", () => {
    const r = aplicarNotas([nota("n1", { importante: true }), nota("n2")], { notaBorrar: "n1" }, "a@b.c", ahora, "nx");
    assert.ok("notas" in r && r.notas.length === 1 && r.notas[0].id === "n2");
  });

  it("pone y quita la estrella sin tocar lo demás", () => {
    const puesta = aplicarNotas([nota("n1"), nota("n2")], { notaEstrella: { id: "n2", importante: true } }, "a@b.c", ahora, "nx");
    assert.ok("notas" in puesta && puesta.notas[1].importante && !puesta.notas[0].importante);
    if ("notas" in puesta) {
      const quitada = aplicarNotas(puesta.notas, { notaEstrella: { id: "n2", importante: false } }, "a@b.c", ahora, "nx");
      assert.ok("notas" in quitada && !quitada.notas[1].importante);
    }
  });

  it("borrar o marcar una nota que ya no existe da 404 (otro panel la borró)", () => {
    for (const cambio of [{ notaBorrar: "zz" }, { notaEstrella: { id: "zz", importante: true } }]) {
      const r = aplicarNotas([nota("n1")], cambio, "a@b.c", ahora, "nx");
      assert.ok("codigo" in r && r.codigo === 404);
    }
  });

  it("no cambia la lista original", () => {
    const original = [nota("n1")];
    aplicarNotas(original, { notaNueva: "x" }, "a@b.c", ahora, "n2");
    aplicarNotas(original, { notaBorrar: "n1" }, "a@b.c", ahora, "n2");
    assert.equal(original.length, 1);
  });

  it("la nota heredada se puede borrar como cualquier otra", () => {
    const heredada = notasGuardadas({ nota: "vieja" });
    const r = aplicarNotas(heredada, { notaBorrar: "antigua" }, "a@b.c", ahora, "nx");
    assert.ok("notas" in r && r.notas.length === 0);
  });
});

describe("tokenDeCabecera", () => {
  it("saca el token de una cabecera bien formada", () => {
    assert.equal(tokenDeCabecera("Bearer abc.def.ghi"), "abc.def.ghi");
  });

  it("rechaza lo que no lo es", () => {
    for (const mala of [undefined, "", "abc", "Bearer ", "Basic abc", ["Bearer abc"]]) {
      assert.equal(tokenDeCabecera(mala), null, `debería rechazar ${String(mala)}`);
    }
  });
});
