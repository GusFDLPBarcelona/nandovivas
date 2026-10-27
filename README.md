# NandoVivas — tienda en línea

Tienda de un diseñador gráfico en activo: catálogo con tallas y colores, cobro con tarjeta, correo de confirmación y un panel de administración desde el que el cliente lo gobierna todo sin que nadie despliegue nada.

**→ [nandovivas.com](https://nandovivas.com)**

![Ficha de producto de la tienda](docs/ficha-producto.png)

---

## Qué es esto

Nando Vivas es diseñador gráfico e ilustrador en Barcelona. Vendía su obra por mensajes privados y hojas de cálculo. Esta es la tienda que lo sustituye.

Es el proyecto final del curso de Angular de IT Academy, pero no es un ejercicio: hay un cliente real, un dominio real y un circuito de compra que mueve dinero. Eso cambia las decisiones. Un ejercicio se entrega; esto tiene que seguir funcionando el martes que viene sin que nadie esté mirando.

El cliente decide cómo se ve. Yo, cómo funciona.

**Stack:** Angular 18 (standalone, señales) · Firestore · Cloud Functions v2 en TypeScript · Stripe · Firebase Hosting

---

## Decisiones técnicas

Seis problemas reales y cómo se resolvieron. Cada uno tiene su commit, y el mensaje explica el razonamiento entero.

### El precio no viaja desde el navegador

El cliente manda identificadores de producto y cantidades. **El servidor recalcula el total** leyendo los precios de Firestore, y es ese total el que se le pide a Stripe. Un navegador manipulado no puede comprarse un cuadro por dos euros.

### No se puede vender dos veces la última pieza

El stock se descuenta dentro de una **transacción de Firestore**, leyendo y escribiendo de forma atómica. Dos personas comprando la última unidad a la vez no pueden ganar las dos.

### El correo de confirmación no se manda dos veces

Stripe reintenta sus webhooks ante cualquier duda, así que la misma notificación puede llegar varias veces. La función que confirma el pedido **devuelve el pedido solo cuando ha sido esa llamada la que lo ha confirmado**, y `null` en los reintentos. La idempotencia del correo sale gratis de la propia transacción, sin una marca aparte que mantener sincronizada.

### Los datos de los clientes no se pueden leer desde un navegador

La colección `orders` **no aparece en las reglas de seguridad**, y es deliberado. En Firestore lo que no está permitido está prohibido, así que dejarla fuera del archivo es lo que la mantiene fuera de alcance. Solo la tocan funciones de servidor con el SDK de administrador, que no pasa por las reglas.

### Las reglas de seguridad están versionadas, y el acceso se da sin desplegar

Vivían únicamente dentro de la consola de Firebase: sin historial, sin revisión posible y sin nada a lo que volver. Ahora están en `firestore.rules`, dentro del repositorio.

Y ya no dicen «cualquiera con la sesión iniciada» sino **quién**: la lista de administradores es una colección de Firestore, un documento por UID. Dar o quitar acceso es crear o borrar un documento.

### El contenido cambia sin tocar código

Los textos legales, las tarifas de envío por zonas y el catálogo viven en Firestore y se editan desde el panel. Las cinco páginas legales son **un solo componente** que decide qué mostrar por la URL, con un conversor de Markdown propio de un centenar de líneas que escapa el HTML de entrada antes de tocar nada.

Se hizo así para que la coherencia visual la garantice el código y no la disciplina de quien escriba el siguiente documento.

---

## Las dos pantallas que sostienen todo lo anterior

![Checkout](docs/checkout.png)

*El checkout. Tres pasos plegables, validación del código postal contra el país, el resumen del pedido siempre a la vista y el formulario de pago de Stripe al final.*

![Panel de administración](docs/haupstadt-producto.png)

*Haupstadt, el panel. Un producto con sus colores, su stock por variante, su galería y su texto alternativo para accesibilidad. Es una segunda aplicación completa dentro del mismo repositorio, y es la mitad del trabajo del proyecto.*

---

## Piezas reutilizables

Escritas pensando en que salieran de aquí:

- **Sistema de documentos legales** — un componente, un servicio de solo lectura y el conversor de Markdown. Cambiando la colección sirve para cualquier sitio con textos que el cliente edita.
- **Carousel táctil** — con la corrección del doble deslizado al cruzar de la última foto a la primera, que se resuelve escuchando `scrollend` en lugar del final del gesto.
- **Modelo de zonas de envío** — países, servicios, precio, plazo y umbral de envío gratis, todo configurable sin código.
- **Barra de vuelta fija** — el patrón de navegación que comparten carrito, ficha, checkout y confirmación.

---

## Arrancarlo en local

```bash
cd nandovivas
npm install
npm start
```

Queda en `http://localhost:4200`.

Hace falta un proyecto de Firebase propio y rellenar `src/environments/`. Sin credenciales arranca, pero no trae datos: el catálogo y los textos viven en Firestore.

La carpeta `backend/` es de la primera etapa del proyecto, cuando los datos estaban en MySQL con una API en Node. Se conserva porque es parte de su historia; no se usa.

---

## Estado

Desplegado y funcionando en **[nandovivas.com](https://nandovivas.com)**. El circuito de compra completo está verificado de punta a punta, incluido el webhook y el correo de confirmación.

Lo que no está cerrado, por si alguien lo busca antes de preguntar:

- **Stripe sigue en modo prueba.** Pasa a cobro real cuando el cliente active su cuenta.
- **Los puntos de recogida de InPost** todavía no se eligen desde el checkout. El cliente selecciona el servicio pero no la taquilla.
- **El aviso legal** espera los datos fiscales del cliente.

La experiencia me va enseñando que ningún proyecto está definitivamente terminado: mejorarlo acaba siendo un deporte.

---

## Cómo se construyó

Trabajé con Claude como herramienta de desarrollo durante todo el proyecto: para revisar código, para proponer alternativas que yo no conocía y para escribir las partes mecánicas mientras yo decidía la dirección.

Las decisiones son mías, y cada cambio está verificado en el navegador antes de entrar. El historial de commits lo documenta: cada mensaje explica qué problema había y por qué se resolvió así — también cuando la primera solución no funcionó.

---

**Gustavo Mujica** — [github.com/gusfdlpbarcelona](https://github.com/gusfdlpbarcelona)
