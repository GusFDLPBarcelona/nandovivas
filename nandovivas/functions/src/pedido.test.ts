// Qué campos de un pedido salen del servidor, y hacia quién.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { leerCambio, pedidoParaCliente, pedidoParaPanel, tokenDeCabecera } from "./pedido";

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
  const bueno = { id: "AbC123", seguimiento: " PQ 123 \n", nota: " frágil ", enviar: true };

  it("limpia los espacios sobrantes", () => {
    assert.deepEqual(leerCambio(bueno), { id: "AbC123", seguimiento: "PQ 123", nota: "frágil", etiqueta: false, enviar: true, deshacer: false, visto: false, avisar: false });
  });

  it("lo que no viene no aparece, para no borrarlo sin querer", () => {
    assert.deepEqual(leerCambio({ id: "a", etiqueta: true }), { id: "a", etiqueta: true, enviar: false, deshacer: false, visto: false, avisar: false });
    assert.deepEqual(leerCambio({ id: "a", nota: "" }), { id: "a", nota: "", etiqueta: false, enviar: false, deshacer: false, visto: false, avisar: false });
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
    assert.equal(leerCambio({ id: "a", nota: "x", avisar: true })?.avisar, false);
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
      { ...bueno, nota: "x".repeat(2001) },
    ]) {
      assert.equal(leerCambio(malo), null, JSON.stringify(malo)?.slice(0, 60));
    }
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
