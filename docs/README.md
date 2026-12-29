# NandoVivas en imágenes

**Castellano** · [English](README.en.md)

Lo que se ve al entrar en [nandovivas.com](https://nandovivas.com) y lo que solo ve Nando, sin necesidad de usuario.

**[Visitar la web](https://nandovivas.com)** · **[Ver el código](../README.md)** · **[El panel por dentro](panel.md)** · **[Cómo funciona](#cómo-funciona-por-dentro)** · **[La historia](historia.md)**

---

## La portada

![Pasan cuatro trabajos de Nando y, al mover el ratón, aparecen las flechas](carousel.gif)

El trabajo de Nando a pantalla completa. Las imágenes pasan solas, y las flechas aparecen al mover el ratón.

## La tienda

### Comprar una gorra

![Se elige una gorra, se añade al carrito, se rellena el envío y se escribe la tarjeta](compra.gif)

*La tienda avisa de que ese código postal no aparece en Bélgica, pero deja seguir hasta el pago. La tarjeta es de prueba.*

## En el móvil

![Portfolio, ficha de producto y carrito en un teléfono](movil.jpg)

---

## El panel de Nando

Es la parte privada. Desde aquí Nando gestiona su web sin tocar código. Los pedidos y clientes que aparecen son inventados.

### Preparar un pedido

![En el panel se abre la lista de pedidos y, dentro, uno de ellos](pedido.gif)

### Editar un proyecto

![Se abre un proyecto, se le añade una categoría y se escribe un enlace](editar-proyecto.gif)

### Cambiar tallas y stock

![Se cambian las unidades de una talla y se añade una nueva](tallas-stock.gif)

**[Ver el resto del panel: portada, productos, envíos y acceso →](panel.md)**

---

## Cómo funciona por dentro

- **El precio lo calcula el servidor.** Cambiarlo en la página no cambia lo que se cobra. [`checkout.ts`](../nandovivas/functions/src/checkout.ts)
- **El pago lo confirma Stripe, no el navegador.** Si el cliente cierra la pestaña justo después de pagar, el pedido se registra igual. [`webhook.ts`](../nandovivas/functions/src/webhook.ts)
- **El pedido y el stock cambian a la vez, o no cambia ninguno.** Si Stripe repite el aviso, el stock no se descuenta dos veces. [`webhook.ts`](../nandovivas/functions/src/webhook.ts)
- **Volver atrás no duplica la compra.** Quien corrige la dirección antes de pagar conserva el mismo pedido y el mismo cobro. [`checkout.ts`](../nandovivas/functions/src/checkout.ts)
- **Los datos de los clientes no se leen directamente de la base de datos.** Los entrega el servidor, y la lista de pedidos solo la ve un administrador. [`firestore.rules`](../nandovivas/firestore.rules) · [`orders-admin.ts`](../nandovivas/functions/src/orders-admin.ts)
- **El envío depende del país y, si hace falta, del código postal.** El panel no deja guardar zonas que se contradigan. [`reglas.ts`](../nandovivas/functions/src/reglas.ts) · [`zonas-envio.ts`](../nandovivas/src/app/shared/zonas-envio.ts)
- **Un correo que no sale no pasa desapercibido.** El panel lo señala en ese pedido. [`webhook.ts`](../nandovivas/functions/src/webhook.ts) · [`orders-admin.ts`](../nandovivas/functions/src/orders-admin.ts)
- **Los textos legales guardan su historial.** Desde el panel no se puede modificar ni borrar. [`legal-admin.service.ts`](../nandovivas/src/app/haupstadt/services/legal-admin.service.ts) · [`firestore.rules`](../nandovivas/firestore.rules)

---

## El camino

![Commits por mes, de diciembre de 2024 a diciembre de 2026](progreso.svg)

Empecé esta web tres veces, y una barra de navegación casi me hace dejarlo.

**[Historia completa del proyecto →](historia.md)**
