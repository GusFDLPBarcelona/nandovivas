# Crear la ruta

En 2025 pasé meses peleando con una barra de navegación. Solo tenía que esconderse al bajar por la página.

Era el proyecto final de mi curso de Angular: la web del artista Nando Vivas.

El curso había ido muy deprisa y yo llegaba con muchas piezas y sin un mapa. Las creaba, las conectaba y, cuando algo se rompía, intentaba seguir el camino que llevaba hasta el fallo. A menudo ese camino no existía y tenía que crearlo yo.

![Portada de nandovivas.com](portada.jpg)

## Tres arranques

Y así avancé mucho. Empecé el proyecto tres veces en mes y medio: la primera, con unos pocos componentes; la segunda, rehaciendo el servidor entero; la tercera, con su propia base de datos.

Cada vez tiraba lo anterior y me quedaba con lo aprendido. Esa tercera estructura es la que sigue en pie.

Eso me lo había enseñado [Rodrigo Lorenzo](https://www.linkedin.com/in/rodrigo-lorenzo-764164195/), mi profesor particular, programador senior y con una paciencia de oro: escribir el código es la parte corta; corregirlo es la larga.

Y corregir un fallo, descubrí, era la mejor manera de entenderlo y de aprender. Me enseñó sobre todo a debugar, el oráculo definitivo para ver qué están haciendo tus datos realmente.

## Una barra de navegación

Con la barra no bastó. CSS contra JavaScript contra Angular: arreglaba la barra y se estropeaban los filtros, arreglaba los filtros y saltaba la página.

Llegó un momento en que ya no veía un problema de programación. Veía una prueba de que yo no servía para esto.

Entonces escribí a [Miranda Callejón](https://www.linkedin.com/in/miranda-callej%C3%B3n-huertes/), compañera de clase, y le dije que estaba paralizado. Llegué con un drama y ella lo sacudió con alegría.

Hubo café, bollos y un par de ramas de código con sus soluciones, pero lo que hizo de verdad fue devolverle al problema su tamaño: era una barra de navegación, un tema de programación.

Y la resolvió. La barra por fin funcionaba. Una semana después, el cliente prefirió otra cosa: la quería siempre visible.

Es su web y estaba en su derecho. Yo volví a la casilla de salida, con las mismas dudas. Terminé lo que pude y el proyecto se quedó parado cuatro meses.

Lo que no se paró fue una idea que mi profesor me repetía siempre y que Miranda me refrescó: **que yo sí podía**.

## Volver con un mapa

En marzo de 2026 volví. Había cambiado el orden de las cosas: **antes de escribir una línea, pensaba qué tenía que pasar, para quién y en qué pasos**.

Y empecé a utilizar Claude Code, hoy una herramienta cotidiana: con ella investigo cómo resuelven un problema programadores consolidados, comparo ideas y busco mejoras. Así, cuando elijo un camino, sé mucho mejor por qué lo elijo.

Se veía venir desde 2024 que la IA cambiaría este oficio, y preferí incorporarla antes que después. Surfear un cambio de paradigma es la clave para que la ola no te desplace hacia atrás.

Trabajamos como en un ping-pong: uno lanza una idea, el otro la devuelve mejorada o le encuentra el fallo, y de ese ir y venir sale la ruta y se multiplica el acceso al conocimiento.

El ritmo también se multiplicó. Solo en marzo hubo **74 commits**, tantos como en los quince meses anteriores, y en ese mes la web cambió de base de datos, nació el panel de gestión y se publicó.

![Commits por mes, de diciembre de 2024 a diciembre de 2026](progreso.svg)

Ahí afiancé lo que el curso me había enseñado deprisa: evaluando cada solución, mirándola desde distintos puntos de vista y estudiando cómo la resuelven sitios consolidados, para medirme con ellos y no solo para admirarlos.

## Primero se deshace, después se teoriza

Decidir también es llevar la contraria. En agosto, la ficha de producto, que funcionaba, dejó de hacerlo: la foto, que debía quedarse quieta, empezó a moverse con el texto.

Claude tenía una explicación muy elegante, e incluso argumentaba técnicamente por qué mi sospecha estaba equivocada. Yo tenía una certeza más simple: antes iba bien.

Pedí deshacer los cambios uno a uno, empezando por el que yo sospechaba, y era ese: una sola línea que habíamos quitado porque parecía inútil.

Encontrarla llevó unas horas. Rehacer la ficha para que no dependiera de esa línea, y para que cupiera en cualquier pantalla, llegó semanas después.

Era lo mismo que hacía en 2025, recorrer el camino hasta el fallo. Solo que ahora el camino estaba dibujado y los cambios, bien documentados.

De aquel día salió una pauta que sigo usando: **si algo funcionaba, primero se deshace y después se teoriza**.

## Perderme en mi propia tienda

En noviembre pusimos las condiciones de venta en una pestaña nueva, para que nadie perdiera los datos de su compra. Lo probé como lo haría alguien con prisa, y me perdí en mi propia tienda: un cliente no sabe que tiene dos pestañas abiertas.

**Salvábamos los datos, pero perdíamos la venta.** Lo cambiamos antes de abrir.

Pensar como usuario es algo que todos hacemos sin darnos cuenta. Yo aprendí a hacerlo a propósito: a mirar cada pantalla por dentro y saber por dónde abordarla para prevenir los fallos.

![De la tienda al pago: se elige una gorra, se añade al carrito, se rellena el envío y se escribe la tarjeta](compra.gif)

## La noche de la apertura

La tienda abrió el 5 de noviembre. Esa noche los pagos no funcionaban.

Seguimos el rastro paso a paso, hasta un número de cuenta escondido dentro de un identificador: la web usaba las claves reales y el servidor, las de prueba. **Quedó resuelto esa misma noche.**

## Hoy

Hoy tengo claro adónde voy cuando empiezo un desarrollo. Lo que antes llamaba duda es ahora una certeza: casi siempre hay varias soluciones, y mi trabajo es encontrar, con paciencia y constancia, la óptima para lo que tengo delante.

> **Y si no hay camino, se crea.**

Gracias a Rodrigo, a apoyos como el de Miranda y a no dejar de formarme, [nandovivas.com](https://nandovivas.com) pasó de ser un sprint final a una tienda real. Desde su propio panel, Nando gestiona proyectos, productos, textos, pedidos y envíos nacionales e internacionales, y la tienda avisa por correo a sus clientes.

Más de cien tests vigilan lo más delicado: el carrito, los envíos, el stock, el cobro y los accesos.

![En el panel se abre la lista de pedidos y, dentro, uno de ellos](pedido.gif)

Mi segundo proyecto, [tangoneta.com](https://tangoneta.com), ya está en producción, y un tercero entra en fase de diseño.

Hoy me siento cómodo con mi nueva situación, satisfecho por estos pequeños logros y ávido de nuevos retos.

La barra de navegación que debía esconderse al bajar, y que casi me convence de que yo no podía programar, sigue siempre visible.

Soy Gustavo E. J. Mujica, programador.

---

[← Volver al proyecto](../README.md)
