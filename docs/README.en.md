# NandoVivas in pictures

[Castellano](README.md) · **English**

What everyone sees at [nandovivas.com](https://nandovivas.com), and what only Nando sees. No login needed.

**[Visit the site](https://nandovivas.com)** · **[See the code](../README.en.md)** · **[Inside the admin panel](panel.en.md)** · **[How it works](#how-it-works-inside)** · **[The story (in Spanish)](historia.md)**

---

## The home page

![Four of Nando's works slide past and, when the mouse moves, the arrows appear](carousel.gif)

Nando's work, full screen. The images move on by themselves, and the arrows appear when the mouse moves.

## The shop

### Buying a cap

![A cap is chosen, added to the cart, the shipping form is filled in and the card is entered](compra.gif)

*The shop warns that the postal code is not found in Belgium, but lets the customer carry on to payment. The card is a test one.*

## On a phone

![Portfolio, product page and cart on a phone](movil.jpg)

---

## The admin panel

This is the private side. Nando runs his site from here without touching code. The panel is in Spanish, his language. The orders and customers shown are made up.

### Preparing an order

![The order list is opened in the panel, and then one of the orders](pedido.gif)

### Editing a project

![A project is opened, a category is added and a link is typed in](editar-proyecto.gif)

### Changing sizes and stock

![The units of one size are changed and a new size is added](tallas-stock.gif)

**[See the rest of the panel: home page, products, shipping and sign-in →](panel.en.md)**

---

## How it works inside

- **The server calculates the price.** Changing it on the page does not change what is charged. [`checkout.ts`](../nandovivas/functions/src/checkout.ts)
- **Stripe confirms the payment, not the browser.** If the customer closes the tab right after paying, the order is still recorded. [`webhook.ts`](../nandovivas/functions/src/webhook.ts)
- **The order and the stock change together, or neither does.** If Stripe repeats the notice, the stock is not reduced twice. [`webhook.ts`](../nandovivas/functions/src/webhook.ts)
- **Going back does not duplicate the purchase.** Anyone who corrects their address before paying keeps the same order and the same payment. [`checkout.ts`](../nandovivas/functions/src/checkout.ts)
- **Customer data is never read straight from the database.** The server hands it over, and only an administrator can see the list of orders. [`firestore.rules`](../nandovivas/firestore.rules) · [`orders-admin.ts`](../nandovivas/functions/src/orders-admin.ts)
- **Shipping depends on the country and, where needed, the postal code.** The panel will not save zones that contradict each other. [`reglas.ts`](../nandovivas/functions/src/reglas.ts) · [`zonas-envio.ts`](../nandovivas/src/app/shared/zonas-envio.ts)
- **An email that fails to send does not go unnoticed.** The panel flags it on that order. [`webhook.ts`](../nandovivas/functions/src/webhook.ts) · [`orders-admin.ts`](../nandovivas/functions/src/orders-admin.ts)
- **The legal texts keep their history.** It cannot be edited or deleted from the panel. [`legal-admin.service.ts`](../nandovivas/src/app/haupstadt/services/legal-admin.service.ts) · [`firestore.rules`](../nandovivas/firestore.rules)

---

## The road

![Commits per month, from December 2024 to December 2026](progreso.en.svg)

I started this site three times, and a navigation bar nearly made me give up.

**[Full story of the project (in Spanish) →](historia.md)**
