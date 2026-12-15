// El aviso de envío que recibe el cliente.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { construirAvisoEnvio } from "./email";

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
