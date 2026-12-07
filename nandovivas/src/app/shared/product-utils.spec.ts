import { isSoldOut, soldOutLabel } from './product-utils';
import { Product } from '../interfaces/product';

// Un producto sin tallas ni colores, con stock. Cada test cambia lo suyo.
function producto(cambios: Partial<Product> = {}): Product {
  return {
    name: 'Vapor X',
    description: '',
    price: 15,
    category: 'print',
    image: 'foto.png',
    hasSizes: false,
    hasColors: false,
    stock: 4,
    active: true,
    ...cambios,
  };
}

describe('isSoldOut', () => {
  // Los cuatro tipos de producto guardan el stock en un sitio distinto. La
  // función tiene que mirar en el correcto para cada uno.

  describe('sin tallas ni colores: el stock está en el producto', () => {
    it('con stock, se vende', () => {
      expect(isSoldOut(producto({ stock: 4 }))).toBeFalse();
    });

    it('a cero, agotado', () => {
      expect(isSoldOut(producto({ stock: 0 }))).toBeTrue();
    });

    it('sin el campo stock, agotado: mejor no vender que vender lo que no hay', () => {
      expect(isSoldOut(producto({ stock: undefined }))).toBeTrue();
    });
  });

  describe('con tallas: el stock está en cada talla', () => {
    const conTallas = (m: number, l: number) =>
      producto({ hasSizes: true, sizes: [{ label: 'M', stock: m }, { label: 'L', stock: l }] });

    it('con una talla que quede, se vende', () => {
      expect(isSoldOut(conTallas(0, 2))).toBeFalse();
    });

    it('con todas a cero, agotado', () => {
      expect(isSoldOut(conTallas(0, 0))).toBeTrue();
    });
  });

  describe('con colores: el stock está en cada color', () => {
    it('con un color que quede, se vende', () => {
      const p = producto({
        hasColors: true,
        colors: [{ name: 'Negro', image: '', stock: 0 }, { name: 'Rosa', image: '', stock: 1 }],
      });

      expect(isSoldOut(p)).toBeFalse();
    });

    it('con todos a cero, agotado', () => {
      const p = producto({ hasColors: true, colors: [{ name: 'Negro', image: '', stock: 0 }] });

      expect(isSoldOut(p)).toBeTrue();
    });
  });

  describe('con colores y tallas: el stock está en cada talla de cada color', () => {
    const camiseta = (rosaM: number) =>
      producto({
        hasColors: true,
        hasSizes: true,
        colors: [
          { name: 'Negro', image: '', sizes: [{ label: 'M', stock: 0 }] },
          { name: 'Rosa', image: '', sizes: [{ label: 'M', stock: rosaM }] },
        ],
      });

    it('con una sola combinación disponible, se vende', () => {
      expect(isSoldOut(camiseta(1))).toBeFalse();
    });

    it('con todas a cero, agotado', () => {
      expect(isSoldOut(camiseta(0))).toBeTrue();
    });

    it('ignora el stock suelto del producto: no es el que cuenta en este tipo', () => {
      const p = camiseta(0);
      p.stock = 10;

      expect(isSoldOut(p)).toBeTrue();
    });
  });

  describe('el interruptor manual de Nando', () => {
    it('marca agotado aunque quede stock', () => {
      expect(isSoldOut(producto({ stock: 4, outOfStock: true }))).toBeTrue();
    });
  });
});

describe('soldOutLabel', () => {
  it('una pieza única se ha vendido: «Sold Out»', () => {
    expect(soldOutLabel(producto({ stockType: 'unique' }))).toBe('Sold Out');
  });

  it('lo que se repone está temporalmente sin existencias: «Out of Stock»', () => {
    expect(soldOutLabel(producto({ stockType: 'restockable' }))).toBe('Out of Stock');
    expect(soldOutLabel(producto({ stockType: undefined }))).toBe('Out of Stock');
  });
});
