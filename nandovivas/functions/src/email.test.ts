// El aviso de envío que recibe el cliente.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { construirAvisoCorreccion, construirAvisoEnvio } from "./email";

const pedido = {
  numero: "NV-1024",
  cliente: { nombre: "Laura <b>", email: "laura@example.com" },
  direccion: { linea1: "Carrer de Mostra 45", ciudad: "València", codigoPostal: "46001", pais: "ES" },
  seguimiento: "PQ123",
  nota: "cliente pesado",
};

describe("construirAvisoEnvio", () => {
  it("lleva el seguimiento, y nunca la nota de Nando", () => {
    const { asunto, texto, html } = construirAvisoEnvio("id1", pedido);
    assert.ok(asunto.includes("NV-1024"));
    for (const version of [texto, html]) {
      assert.ok(version.includes("PQ123"));
      assert.ok(!version.includes("cliente pesado"));
    }
  });

  it("sin seguimiento no deja un hueco vacío", () => {
    const { texto, html } = construirAvisoEnvio("id1", { ...pedido, seguimiento: null });
    assert.ok(!/tracking/i.test(texto + html));
  });

  it("escapa lo que escribió el cliente", () => {
    assert.ok(!construirAvisoEnvio("id1", pedido).html.includes("Laura <b>"));
  });
});

describe("construirAvisoCorreccion", () => {
  it("dice que no ha salido y pide ignorar el aviso anterior", () => {
    const { asunto, texto, html } = construirAvisoCorreccion("id1", pedido);
    assert.ok(asunto.includes("correction"));
    for (const salida of [texto, html]) {
      assert.ok(salida.includes("by mistake"));
      assert.ok(salida.includes("disregard our previous email"));
    }
  });

  it("escapa el nombre del cliente en el HTML", () => {
    assert.ok(!construirAvisoCorreccion("id1", pedido).html.includes("Laura <b>"));
  });

  it("no inventa un motivo ni un seguimiento", () => {
    const { texto } = construirAvisoCorreccion("id1", { ...pedido, seguimiento: "PQ999" });
    assert.ok(!texto.includes("PQ999"));
  });
});
