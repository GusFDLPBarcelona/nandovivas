import * as nodemailer from "nodemailer";

/**
 * Correo de confirmación del pedido.
 *
 * Se manda desde `info@nandovivas.com`, que es la misma cuenta que ya usa el
 * formulario de contacto: su contraseña de aplicación vive en el secreto
 * `GMAIL_APP_PASSWORD`. Al salir de esa dirección, cuando el cliente pulsa
 * "Responder" escribe directamente a Nando, sin necesidad de `Reply-To`.
 *
 * ── Por qué el HTML de aquí parece de 2003 ──
 *
 * El correo no es la web. No hay hoja de estilos externa, Outlook no entiende
 * flexbox ni grid, las tipografías de Google no cargan y muchos clientes
 * descartan el `background-color` del body. De ahí las tres reglas que
 * gobiernan este archivo:
 *
 *  1. Maquetación con `<table>`, no con `div` y flex.
 *  2. Todos los estilos EN LÍNEA, atributo por atributo.
 *  3. El fondo gris se pinta en una tabla envolvente y además en `bgcolor`,
 *     porque un solo sitio no basta en todos los clientes.
 *
 * Se envía también una versión en texto plano. No es decorativo: hay clientes
 * que bloquean el HTML por defecto, y un correo sin alternativa de texto puntúa
 * peor en los filtros de spam.
 */

const GRIS_FONDO = "#c7c7c7";
const NEGRO = "#1a1a1a";
const TIPO = "'Inter', Helvetica, Arial, sans-serif";
const SITIO = "https://nandovivas.com";

interface LineaPedido {
  nombre: string;
  size?: string;
  color?: string;
  cantidad: number;
  centimos: number;
}

/** Los importes viajan en céntimos enteros para no arrastrar decimales. */
function euros(centimos: number): string {
  return (Number(centimos) / 100).toFixed(2);
}

function variante(linea: LineaPedido): string {
  return [linea.color, linea.size].filter(Boolean).join(" · ");
}

function escapar(texto: unknown): string {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Rótulo en versales pequeñas, como los de la web. */
function rotulo(texto: string): string {
  return `<p style="margin:0 0 7px;font:700 10px/1.2 ${TIPO};letter-spacing:.08em;` +
         `text-transform:uppercase;color:${NEGRO};opacity:.55;">${texto}</p>`;
}

function filaTotal(etiqueta: string, valor: string, fuerte = false): string {
  const peso = fuerte ? "700" : "400";
  const borde = fuerte ? `border-top:1px solid rgba(26,26,26,.3);padding-top:10px;` : "";
  return `<tr>
    <td style="${borde}font:${peso} 14px/1.4 ${TIPO};color:${NEGRO};padding:2px 0;">${etiqueta}</td>
    <td align="right" style="${borde}font:${peso} 14px/1.4 ${TIPO};color:${NEGRO};padding:2px 0;">${valor}</td>
  </tr>`;
}

export function construirCorreo(orderId: string, pedido: any): {
  asunto: string;
  texto: string;
  html: string;
} {
  const numero = String(pedido.numero ?? "");
  const nombre = String(pedido.cliente?.nombre ?? "");
  const lineas: LineaPedido[] = pedido.lineas ?? [];
  const dir = pedido.direccion ?? {};
  const envio = pedido.envio ?? {};
  const totales = pedido.totales ?? {};

  const calle = [dir.linea1, dir.linea2].filter(Boolean).join(", ");
  const metodo = [envio.servicioNombre, envio.plazo].filter(Boolean).join(" — ");
  const enlace = `${SITIO}/order/${orderId}`;

  // ── Texto plano ──
  const texto = [
    `Thank you, ${nombre}`,
    "",
    `Your order ${numero} is confirmed.`,
    "",
    "ITEMS",
    ...lineas.map((l) => {
      const v = variante(l);
      return `- ${l.nombre}${v ? ` (${v})` : ""} x${l.cantidad}  EUR ${euros(l.centimos)}`;
    }),
    "",
    `Subtotal: EUR ${euros(totales.subtotalCentimos ?? 0)}`,
    envio.gratis ? "Shipping: Free" : `Shipping: EUR ${euros(totales.envioCentimos ?? 0)}`,
    `Total: EUR ${euros(totales.totalCentimos ?? 0)}`,
    "",
    "SHIPPING TO",
    nombre,
    calle,
    `${dir.codigoPostal ?? ""} ${dir.ciudad ?? ""}`,
    String(dir.pais ?? ""),
    metodo,
    "",
    "WHAT HAPPENS NEXT",
    "1. Nando prepares your parcel by hand.",
    "2. We'll let you know when it's on its way.",
    "3. Anything to tell us? Just reply to this email.",
    "",
    `Follow your order (tracking will appear there once it ships): ${enlace}`,
    "",
    "nandovivas.com",
  ].join("\n");

  // ── HTML ──
  const filasArticulos = lineas.map((l) => {
    const v = variante(l);
    return `<tr>
      <td style="padding:4px 0;font:400 14px/1.35 ${TIPO};color:${NEGRO};">
        <strong style="font-weight:700;">${escapar(l.nombre)}</strong>
        ${v ? `<br><span style="font-size:10px;text-transform:uppercase;letter-spacing:.03em;opacity:.6;">${escapar(v)}</span>` : ""}
      </td>
      <td align="right" style="padding:4px 0;font:400 14px/1.35 ${TIPO};color:${NEGRO};opacity:.6;white-space:nowrap;">
        &times; ${escapar(l.cantidad)}
      </td>
      <td align="right" style="padding:4px 0 4px 14px;font:400 14px/1.35 ${TIPO};color:${NEGRO};white-space:nowrap;">
        &euro; ${euros(l.centimos)}
      </td>
    </tr>`;
  }).join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Order ${escapar(numero)} — Nando Vivas</title>
</head>
<!-- El gris va en bgcolor Y en style: hay clientes que ignoran uno de los dos -->
<body style="margin:0;padding:0;background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
  <tr>
    <td align="center" style="padding:32px 16px;">

      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"
             style="width:560px;max-width:100%;">

        <!-- Saludo -->
        <tr><td style="padding-bottom:4px;">
          <h1 style="margin:0;font:700 20px/1.3 ${TIPO};color:${NEGRO};">
            Thank you, ${escapar(nombre)}
          </h1>
        </td></tr>
        <tr><td style="padding-bottom:12px;">
          <p style="margin:0;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            Your order is confirmed. Nando will start preparing it shortly.
          </p>
        </td></tr>
        <tr><td style="padding-bottom:10px;">
          <p style="margin:0;font:400 11px/1.2 ${TIPO};letter-spacing:.06em;text-transform:uppercase;color:${NEGRO};opacity:.7;">
            Order <strong style="font-weight:700;">${escapar(numero)}</strong>
          </p>
        </td></tr>

        <!-- El recibo -->
        <tr><td style="border:1px solid rgba(26,26,26,.22);padding:0 18px;">

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="padding:12px 0;">
              ${rotulo("Items")}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${filasArticulos}
              </table>
            </td></tr>

            <tr><td style="border-top:1px solid rgba(26,26,26,.14);padding:12px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${filaTotal("Subtotal", "&euro; " + euros(totales.subtotalCentimos ?? 0))}
                ${filaTotal("Shipping", envio.gratis ? "Free" : "&euro; " + euros(totales.envioCentimos ?? 0))}
                ${filaTotal("Total", "&euro; " + euros(totales.totalCentimos ?? 0), true)}
              </table>
            </td></tr>

            <tr><td style="border-top:1px solid rgba(26,26,26,.14);padding:12px 0;">
              ${rotulo("Shipping to")}
              <p style="margin:0 0 7px;font:400 14px/1.4 ${TIPO};color:${NEGRO};">
                ${escapar(nombre)}<br>
                ${escapar(calle)}<br>
                ${escapar(dir.codigoPostal)} ${escapar(dir.ciudad)}<br>
                ${escapar(dir.pais)}
              </p>
              <p style="margin:0;font:400 10px/1.1 ${TIPO};letter-spacing:.05em;text-transform:uppercase;color:${NEGRO};opacity:.6;">
                ${escapar(metodo)}
              </p>
            </td></tr>
          </table>

        </td></tr>

        <!-- Qué pasa ahora -->
        <tr><td style="padding-top:16px;">
          <p style="margin:0 0 6px;font:700 14px/1.3 ${TIPO};color:${NEGRO};">What happens next</p>
          <p style="margin:0;font:400 14px/1.4 ${TIPO};color:${NEGRO};">
            1. Nando prepares your parcel by hand.<br>
            2. We'll let you know when it's on its way.<br>
            3. Anything to tell us? Just reply to this email.
          </p>
        </td></tr>

        <!-- El enlace: el correo se queda congelado hoy, la pagina sigue viva y
             mostrara el numero de seguimiento cuando el paquete salga. -->
        <tr><td style="padding-top:20px;border-top:1px solid rgba(26,26,26,.14);">
          <p style="margin:16px 0 0;font:400 11px/1.4 ${TIPO};letter-spacing:.04em;text-transform:uppercase;color:${NEGRO};opacity:.55;">
            <a href="${enlace}" style="color:${NEGRO};">Follow your order &mdash; tracking will appear here once it ships</a>
            &nbsp;&middot;&nbsp;
            <a href="${SITIO}" style="color:${NEGRO};">nandovivas.com</a>
          </p>
        </td></tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { asunto: `Order ${numero} confirmed — Nando Vivas`, texto, html };
}

/** El aviso de que el paquete ha salido. Corto: el recibo ya lo tiene. */
export function construirAvisoEnvio(orderId: string, pedido: any): {
  asunto: string;
  texto: string;
  html: string;
} {
  const numero = String(pedido.numero ?? "");
  const nombre = String(pedido.cliente?.nombre ?? "");
  const seguimiento = String(pedido.seguimiento ?? "");
  const dir = pedido.direccion ?? {};
  const calle = [dir.linea1, dir.linea2].filter(Boolean).join(", ");
  const ciudad = [dir.codigoPostal, dir.ciudad].filter(Boolean).join(" ");
  const enlace = `${SITIO}/order/${orderId}`;

  const texto = [
    `Good news, ${nombre}`,
    "",
    `Your order ${numero} is on its way.`,
    ...(seguimiento ? ["", `Tracking number: ${seguimiento}`] : []),
    "",
    "SHIPPING TO",
    nombre,
    calle,
    ciudad,
    String(dir.pais ?? ""),
    "",
    "Any questions? Just reply to this email.",
    "",
    `Your order: ${enlace}`,
    "",
    "nandovivas.com",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Order ${escapar(numero)} — Nando Vivas</title>
</head>
<body style="margin:0;padding:0;background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"
             style="width:560px;max-width:100%;">
        <tr><td style="padding-bottom:4px;">
          <h1 style="margin:0;font:700 20px/1.3 ${TIPO};color:${NEGRO};">Good news, ${escapar(nombre)}</h1>
        </td></tr>
        <tr><td style="padding-bottom:16px;">
          <p style="margin:0;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            Your order <strong style="font-weight:700;">${escapar(numero)}</strong> is on its way.
          </p>
        </td></tr>
        <tr><td style="border:1px solid rgba(26,26,26,.22);padding:12px 18px;">
          ${seguimiento ? `${rotulo("Tracking number")}
          <p style="margin:0 0 16px;font:700 16px/1.4 ${TIPO};color:${NEGRO};">${escapar(seguimiento)}</p>` : ""}
          ${rotulo("Shipping to")}
          <p style="margin:0;font:400 14px/1.4 ${TIPO};color:${NEGRO};">
            ${[nombre, calle, ciudad, dir.pais].filter(Boolean).map(escapar).join("<br>")}
          </p>
        </td></tr>
        <tr><td style="padding-top:16px;">
          <p style="margin:0;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            Any questions? Just reply to this email.<br>
            <a href="${enlace}" style="color:${NEGRO};">See your order</a>
          </p>
        </td></tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { asunto: `Order ${numero} is on its way — Nando Vivas`, texto, html };
}

/**
 * La corrección: se marcó como enviado un pedido que no había salido. Corto, sin
 * inventar el motivo, y pide ignorar el aviso anterior (su seguimiento, si lo
 * tenía, puede no valer).
 */
export function construirAvisoCorreccion(orderId: string, pedido: any): {
  asunto: string;
  texto: string;
  html: string;
} {
  const numero = String(pedido.numero ?? "");
  const nombre = String(pedido.cliente?.nombre ?? "");
  const enlace = `${SITIO}/order/${orderId}`;

  const texto = [
    `Hello ${nombre}`,
    "",
    `We marked your order ${numero} as shipped by mistake: it hasn't left yet.`,
    "Please disregard our previous email, including any tracking number in it.",
    "We'll write to you again as soon as your parcel is on its way.",
    "",
    "Sorry for the mix-up. Any questions? Just reply to this email.",
    "",
    `Your order: ${enlace}`,
    "",
    "nandovivas.com",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Order ${escapar(numero)} — Nando Vivas</title>
</head>
<body style="margin:0;padding:0;background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="background-color:${GRIS_FONDO};" bgcolor="${GRIS_FONDO}">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"
             style="width:560px;max-width:100%;">
        <tr><td style="padding-bottom:4px;">
          <h1 style="margin:0;font:700 20px/1.3 ${TIPO};color:${NEGRO};">Hello ${escapar(nombre)}</h1>
        </td></tr>
        <tr><td style="border:1px solid rgba(26,26,26,.22);padding:12px 18px;">
          <p style="margin:0 0 10px;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            We marked your order <strong style="font-weight:700;">${escapar(numero)}</strong>
            as shipped by mistake: it hasn't left yet.
          </p>
          <p style="margin:0 0 10px;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            Please disregard our previous email, including any tracking number in it.
            We'll write to you again as soon as your parcel is on its way.
          </p>
          <p style="margin:0;font:400 14px/1.5 ${TIPO};color:${NEGRO};">Sorry for the mix-up.</p>
        </td></tr>
        <tr><td style="padding-top:16px;">
          <p style="margin:0;font:400 14px/1.5 ${TIPO};color:${NEGRO};">
            Any questions? Just reply to this email.<br>
            <a href="${enlace}" style="color:${NEGRO};">See your order</a>
          </p>
        </td></tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { asunto: `Order ${numero}: a correction — Nando Vivas`, texto, html };
}

/** Manda la corrección y dice si salió. Nunca lanza. */
export async function enviarAvisoCorreccion(
  usuario: string,
  clave: string,
  orderId: string,
  pedido: any,
): Promise<boolean> {
  return mandar(usuario, clave, pedido?.cliente?.email, orderId, () => construirAvisoCorreccion(orderId, pedido));
}

/** Manda el aviso de envío y dice si salió. Nunca lanza. */
export async function enviarAvisoEnvio(
  usuario: string,
  clave: string,
  orderId: string,
  pedido: any,
): Promise<boolean> {
  return mandar(usuario, clave, pedido?.cliente?.email, orderId, () => construirAvisoEnvio(orderId, pedido));
}

/**
 * Manda la confirmación y dice si salió.
 *
 * **Nunca lanza.** Quien la llama es el webhook de Stripe, y si allí saltara una
 * excepción responderíamos un error; Stripe reintentaría el aviso y el cliente
 * podría acabar recibiendo el mismo correo varias veces por un fallo que no
 * tiene nada que ver con el cobro.
 */
export async function enviarConfirmacion(
  usuario: string,
  clave: string,
  destino: string,
  orderId: string,
  pedido: any,
): Promise<boolean> {
  return mandar(usuario, clave, destino, orderId, () => construirCorreo(orderId, pedido));
}

async function mandar(
  usuario: string,
  clave: string,
  destino: string | undefined,
  orderId: string,
  construir: () => { asunto: string; texto: string; html: string },
): Promise<boolean> {
  if (!destino) {
    console.error("Pedido sin email de cliente, no se envia el correo:", orderId);
    return false;
  }

  try {
    const { asunto, texto, html } = construir();
    const transporte = nodemailer.createTransport({
      service: "gmail",
      auth: { user: usuario, pass: clave },
    });
    await transporte.sendMail({
      from: `"Nando Vivas" <${usuario}>`,
      to: destino,
      subject: asunto,
      text: texto,
      html,
    });
    return true;
  } catch (error) {
    console.error("No se pudo enviar el correo de", orderId, error);
    return false;
  }
}
