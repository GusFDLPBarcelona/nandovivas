# NandoVivas

**Castellano** · [English](README.en.md)

Portfolio y tienda en línea del diseñador gráfico e ilustrador Nando Vivas, con un panel desde el que él mismo lo gestiona todo.

**→ [nandovivas.com](https://nandovivas.com)** · **[Ver cómo funciona, en vídeo](docs/README.md)**

![Portada de nandovivas.com: pasan cuatro trabajos de Nando y, al mover el ratón, aparecen las flechas](docs/carousel.gif)

Empezó como el proyecto final (Sprint 9) de mi curso de Angular en la IT Academy de Barcelona Activa. Desde el 5 de noviembre de 2026 es una tienda abierta, con un cliente y pagos de verdad.

**Angular 18 · TypeScript · Firebase (Firestore, Auth, Storage, Cloud Functions, Hosting) · Stripe**

---

## Qué hace

**La web:** portfolio con filtros, tienda con tallas y colores, carrito, pago con tarjeta, página del pedido y correo de confirmación.

**El panel:** Nando cambia la portada, los proyectos, los productos, los envíos y los textos legales sin tocar código ni pedirme nada. También ve los pedidos por enviar, imprime la etiqueta y avisa al cliente cuando el paquete sale.

### Comprar

![De la tienda al pago: se elige una gorra, se añade al carrito, se rellena el envío y se escribe la tarjeta](docs/compra.gif)

*La tienda avisa de que ese código postal no aparece en Bélgica, pero deja seguir hasta el pago. La tarjeta es de prueba.*

### Gestionar un pedido

![En el panel se abre la lista de pedidos y, dentro, uno de ellos](docs/pedido.gif)

*Los pedidos y clientes de esta grabación son inventados.*

### Editar un producto

![Se recorre la ficha de un producto y se prueba una dirección que ya usa otro](docs/editar-producto.gif)

*Si la dirección ya la usa otro producto, dice cuál y no deja guardar.*

**[Ver el panel por dentro →](docs/panel.md)**

### En el móvil

![Portfolio, ficha de producto y carrito en un teléfono](docs/movil.jpg)

---

## El camino

![Commits por mes, de diciembre de 2024 a diciembre de 2026](docs/progreso.svg)

| Cuándo | Qué pasó |
|---|---|
| **Dic 2024** | Primer commit. Angular 18, con un servidor propio en Express y MySQL. Roi, mi profesor particular, me ayuda con la primera estructura. |
| **2025** | Avanza a tirones. En septiembre, Miranda, compañera de clase, me ayuda a desbloquear la pantalla de proyectos y el trabajo vuelve a arrancar. |
| **Oct 2025** | Primer paso hacia Firebase, para que Nando pueda gestionar su web sin depender de un servidor mío. Después, cuatro meses parado. |
| **Mar 2026** | Vuelta con 74 commits en un mes: termina la migración, nace el panel y la web se publica. |
| **May 2026** | Empieza la tienda: productos con variantes, ficha y carrito. |
| **Sep – oct 2026** | Pago con Stripe, pedidos, confirmación por correo y páginas legales. |
| **5 nov 2026** | Abre la tienda. Esa noche los pagos fallan: la web usaba las claves reales de Stripe y el servidor, las de prueba. Lo delató el número de cuenta que Stripe incluye en sus identificadores. |
| **Dic 2026** | Más de cien tests, limpieza del código y pantalla de pedidos. |

**[Historia completa del proyecto →](docs/historia.md)**

La carpeta `backend/` es aquel primer servidor. Ya no se usa, pero forma parte de la historia.

---

## Decisiones que explicaría en una entrevista

- **El precio lo pone el servidor.** El navegador solo dice qué se compra. El total se calcula con los precios guardados en Firestore, así que manipular la página no abarata nada.
- **El pedido lo confirma Stripe, no el navegador.** El cliente puede cerrar la pestaña justo después de pagar. Stripe avisa al servidor, se comprueba su firma, y si el aviso llega dos veces el stock no se descuenta dos veces.
- **Los datos de los clientes no se leen desde el navegador.** La colección de pedidos está cerrada en las reglas de Firestore, también para el panel. Los entrega una función que comprueba antes quién pregunta.
- **El formulario ayuda, pero no estorba.** Rellena la ciudad a partir del código postal y avisa si algo no cuadra, sin impedir la compra. Si el buscador falla, el cliente ni se entera. Está en [`checkout.component.ts`](nandovivas/src/app/components/checkout/checkout.component.ts).
- **Tests donde hay dinero o seguridad.** Carrito, envíos, stock, cobro y accesos. Al escribirlos aparecieron dos fallos que nadie había visto, uno de ellos de seguridad en el panel.

### Lo que falta

- El stock se comprueba antes de cobrar y se descuenta al confirmarse el pago, pero no se reserva entre medias. Si dos personas pagan la última pieza casi a la vez, hay que devolver el dinero a una. Con el volumen actual es un riesgo asumido.
- Adaptar al teléfono el panel de administración, que hoy está pensado para ordenador. La tienda y el portfolio ya funcionan en cualquier pantalla.

---

## Arrancarlo en local

```bash
cd nandovivas
npm install
npm start        # http://localhost:4200
npm test         # tests de la web
```

Los tests del servidor van aparte: `cd functions`, `npm install` y `npm test`.

La configuración de Firebase incluida es la pública de la web, así que en local se ve el catálogo real. Para entrar al panel hace falta una cuenta de administrador.

---

## Cómo lo he construido

Empecé este proyecto cuando todavía estaba en la academia. Roi, mi profesor particular, me enseñó una de las cosas más valiosas de programar: primero se escribe el código y después se corrige, y corregir lleva más tiempo que escribir.

También me enseñó el abecé de la depuración, y es lo que siempre me ha permitido avanzar. Cada fallo que salía a la luz había que corregirlo, y corregirlo significaba comprenderlo.

Desde 2026 programo con Claude Code. Reviso cada cambio; él propone, escribe código conmigo y me explica el porqué de cada solución. Me ha permitido llegar a problemas que antes no habría sabido ni plantear. La forma de trabajar sigue siendo la misma: encontrar el fallo, entenderlo y corregirlo.

El resto lo cuenta el historial de commits, también las veces en que la primera solución no funcionó.

---

## Gracias

- **Rodrigo Lorenzo, «Roi»** ([LinkedIn](https://www.linkedin.com/in/rodrigo-lorenzo-764164195/)), mi profesor particular. Desde el cuarto mes del curso me ayudó a entender más rápido todo lo que llegaba con cada sprint, y en el último, a levantar la primera estructura de este proyecto. A partir de ahí seguí por mi cuenta.
- **Miranda Callejón** ([GitHub](https://github.com/mcallejo-10) · [LinkedIn](https://www.linkedin.com/in/miranda-callej%C3%B3n-huertes/)), compañera de clase. En septiembre de 2025, cuando llevaba meses atascado con la barra de navegación, la resolvió y me animó a continuar. El diseño cambió después, pero me quedó lo más importante: la idea de que sí podía hacerlo.

---

**Gustavo Mujica** · [GitHub](https://github.com/gusfdlpbarcelona)
