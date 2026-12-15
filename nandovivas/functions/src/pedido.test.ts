// Qué campos de un pedido salen del servidor, y hacia quién.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pedidoParaCliente, pedidoParaPanel, tokenDeCabecera } from "./pedido";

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
};

describe("pedidoParaCliente", () => {
  it("no deja salir nada interno", () => {
    const salida = JSON.stringify(pedidoParaCliente("id1", guardado));
    for (const interno of ["pi_123", "stockDescontado", "nota interna", "emailEnviado", "abc"]) {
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
