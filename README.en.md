# NandoVivas

[Castellano](README.md) · **English**

Portfolio and online shop for graphic designer and illustrator Nando Vivas, with an admin panel he uses to run all of it himself.

**→ [nandovivas.com](https://nandovivas.com)** · **[See how it works, on video](docs/README.en.md)**

![nandovivas.com home page: four of Nando's works slide past and, when the mouse moves, the arrows appear](docs/carousel.gif)

It started as the final project (Sprint 9) of my Angular course at IT Academy, Barcelona Activa. Since 5 November 2026 it has been an open shop, with a real client and real payments.

**Angular 18 · TypeScript · Firebase (Firestore, Auth, Storage, Cloud Functions, Hosting) · Stripe**

---

## What it does

**The website:** a filterable portfolio, a shop with sizes and colours, a cart, card payments, an order page and a confirmation email.

**The admin panel:** Nando changes the home page, projects, products, shipping and legal texts without touching code or asking me for anything. He also sees the orders waiting to be shipped, prints the label and lets the customer know when the parcel leaves. The panel is in Spanish, his language.

### Buying

![From the shop to checkout: choosing a cap, adding it to the cart, filling in the shipping details and entering the card](docs/compra.gif)

*The shop warns that the postal code is not found in Belgium, but lets the customer carry on to payment. The card is a test one.*

### Managing an order

![The orders list opens in the admin panel, then one of the orders](docs/pedido.gif)

*The orders and customers in this recording are made up.*

### Editing a product

![Scrolling through a product form and trying an address another product already uses](docs/editar-producto.gif)

*If another product already uses that address, the panel says which one and blocks saving.*

**[A look inside the admin panel →](docs/panel.en.md)**

### On a phone

![Portfolio, product page and cart on a phone](docs/movil.jpg)

---

## The road

![Commits per month, December 2024 to December 2026](docs/progreso.en.svg)

| When | What happened |
|---|---|
| **Dec 2024** | First commit. Angular 18, with my own Express and MySQL server. Roi, my private tutor, helps me with the first structure. |
| **2025** | Progress in fits and starts. In September Miranda, a classmate, helps me get the projects screen unstuck and the work picks up again. |
| **Oct 2025** | First step towards Firebase, so that Nando can manage his site without depending on a server of mine. Then four months at a standstill. |
| **Mar 2026** | Back with 74 commits in one month: the migration is finished, the admin panel is born and the site goes live. |
| **May 2026** | The shop begins: products with variants, product page and cart. |
| **Sep – Oct 2026** | Stripe payments, orders, email confirmation and legal pages. |
| **5 Nov 2026** | The shop opens. That night payments fail: the website was using Stripe's live keys and the server the test ones. The account number that Stripe includes in its identifiers gave it away. |
| **Dec 2026** | Over a hundred tests, a code clean-up and the orders screen. |

The `backend/` folder is that first server. It is no longer used, but it is part of the story.

---

## Decisions I would explain in an interview

- **The server sets the price.** The browser only says what is being bought. The total is calculated from the prices stored in Firestore, so tampering with the page makes nothing cheaper.
- **Stripe confirms the order, not the browser.** The customer can close the tab right after paying. Stripe notifies the server, the signature is verified, and if the notice arrives twice the stock is not deducted twice.
- **Customer data cannot be read from the browser.** The orders collection is locked in the Firestore rules, for the admin panel too. A function hands the orders over after checking who is asking.
- **The form helps without getting in the way.** It fills in the city from the postal code and warns when something does not add up, without blocking the purchase. If the lookup fails, the customer never notices. See [`checkout.component.ts`](nandovivas/src/app/components/checkout/checkout.component.ts).
- **Tests where money or security is involved.** Cart, shipping, stock, charging and access. Writing them turned up two bugs nobody had seen, one of them a security hole in the admin panel.

### What is still missing

- Stock is checked before charging and deducted once the payment is confirmed, but it is not reserved in between. If two people pay for the last item at almost the same time, one of them has to be refunded. At the current volume this is an accepted risk.
- Adapting the admin panel to phones; today it is designed for a computer. The shop and the portfolio already work on any screen.

---

## Running it locally

```bash
cd nandovivas
npm install
npm start        # http://localhost:4200
npm test         # web tests
```

Server tests run separately: `cd functions`, `npm install` and `npm test`.

The Firebase configuration included is the website's public one, so a local run shows the real catalogue. Entering the admin panel requires an administrator account.

Code comments and commit messages are in Spanish.

---

## How I built it

I started this project while I was still at the academy. Roi, my private tutor, taught me one of the most valuable things about programming: first you write the code, then you correct it, and correcting takes longer than writing.

He also taught me the basics of debugging, and that is what has always kept me moving forward. Every bug that came to light had to be fixed, and fixing it meant understanding it.

Since 2026 I have been programming with Claude Code. I review every change; it proposes, writes code with me and explains the reasoning behind each solution. It has let me reach problems I would not even have known how to frame before. The way of working is still the same: find the bug, understand it and fix it.

The commit history tells the rest, including the times the first solution did not work.

---

## Thanks

- **Rodrigo Lorenzo, "Roi"** ([LinkedIn](https://www.linkedin.com/in/rodrigo-lorenzo-764164195/)), my private tutor. From the fourth month of the course, he helped me make sense, faster, of everything each sprint brought, and in the last one, to put together the first structure of this project. From there I carried on by myself.
- **Miranda Callejón** ([GitHub](https://github.com/mcallejo-10) · [LinkedIn](https://www.linkedin.com/in/miranda-callej%C3%B3n-huertes/)), a classmate. In September 2025, after I had been stuck on the navigation bar for months, she solved it and encouraged me to keep going. The design changed later, but the most important thing stayed with me: the idea that I could do it.

---

**Gustavo Mujica** · [GitHub](https://github.com/gusfdlpbarcelona)
