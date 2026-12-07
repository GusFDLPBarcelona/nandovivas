import { TestBed } from '@angular/core/testing';
import { CartService } from './cart.service';
import { CartItem } from '../interfaces/product';

// Una camiseta de 25 € con 3 unidades en talla M. Cada test la modifica con lo
// que necesita, para que se lea de un vistazo qué cambia.
function camiseta(cambios: Partial<CartItem> = {}): CartItem {
  return {
    productId: 'camiseta-llorando',
    name: 'Llorando por dentro',
    price: 25,
    image: 'foto.png',
    size: 'M',
    color: 'Blanco',
    quantity: 1,
    maxStock: 3,
    ...cambios,
  };
}

describe('CartService', () => {
  let carrito: CartService;

  beforeEach(() => {
    // El carrito se guarda en localStorage: sin limpiarlo, un test heredaría
    // lo que dejó el anterior.
    localStorage.clear();
    carrito = TestBed.inject(CartService);
  });

  it('empieza vacío', () => {
    expect(carrito.cart()).toEqual([]);
    expect(carrito.itemCount()).toBe(0);
    expect(carrito.total()).toBe(0);
  });

  it('suma unidades y total al añadir', () => {
    carrito.addItem(camiseta({ quantity: 2 }));

    expect(carrito.itemCount()).toBe(2);
    expect(carrito.total()).toBe(50);
  });

  it('junta en una línea el mismo producto con la misma talla y color', () => {
    carrito.addItem(camiseta());
    carrito.addItem(camiseta());

    expect(carrito.cart().length).toBe(1);
    expect(carrito.cart()[0].quantity).toBe(2);
  });

  it('separa en líneas distintas la misma prenda en otra talla', () => {
    carrito.addItem(camiseta({ size: 'M' }));
    carrito.addItem(camiseta({ size: 'L' }));

    expect(carrito.cart().length).toBe(2);
  });

  it('no deja pasar del stock al ir añadiendo', () => {
    carrito.addItem(camiseta({ quantity: 2 }));
    carrito.addItem(camiseta({ quantity: 5 }));

    expect(carrito.cart()[0].quantity).toBe(3);
  });

  it('avisa con false cuando ya no cabe ni una unidad más', () => {
    carrito.addItem(camiseta({ quantity: 3 }));

    // La ficha usa este false para decir «no quedan más» en vez de fingir
    // que lo ha añadido.
    expect(carrito.addItem(camiseta())).toBeFalse();
    expect(carrito.cart()[0].quantity).toBe(3);
  });

  it('al cambiar la cantidad a mano no baja de 1 ni sube del stock', () => {
    carrito.addItem(camiseta());

    carrito.updateQuantity('camiseta-llorando', 'M', 'Blanco', 0);
    expect(carrito.cart()[0].quantity).toBe(1);

    carrito.updateQuantity('camiseta-llorando', 'M', 'Blanco', 99);
    expect(carrito.cart()[0].quantity).toBe(3);
  });

  it('quita solo la línea pedida', () => {
    carrito.addItem(camiseta({ size: 'M' }));
    carrito.addItem(camiseta({ size: 'L' }));

    carrito.removeItem('camiseta-llorando', 'M', 'Blanco');

    expect(carrito.cart().map(i => i.size)).toEqual(['L']);
  });

  it('sobrevive a recargar la página', () => {
    carrito.addItem(camiseta({ quantity: 2 }));

    // Un servicio nuevo es lo que crea Angular al recargar: solo tiene lo
    // que encuentre en localStorage.
    TestBed.resetTestingModule();
    const recargado = TestBed.inject(CartService);

    expect(recargado.itemCount()).toBe(2);
  });

  it('arranca vacío, sin romperse, si lo guardado está estropeado', () => {
    localStorage.setItem('nv_cart', '{esto no es JSON');
    TestBed.resetTestingModule();

    expect(TestBed.inject(CartService).cart()).toEqual([]);
  });
});
