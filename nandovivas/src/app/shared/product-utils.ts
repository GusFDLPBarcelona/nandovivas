import { Product } from '../interfaces/product';

// Stock real agotado en todas las combinaciones — aplica a cualquier tipo de producto
// (antes solo se comprobaba para piezas únicas).
function isStockDepleted(p: Product): boolean {
  if (!p.hasColors && !p.hasSizes) return (p.stock ?? 0) === 0;
  if (p.hasSizes && !p.hasColors) return (p.sizes ?? []).every(s => s.stock === 0);
  if (p.hasColors && !p.hasSizes) return (p.colors ?? []).every(c => (c.stock ?? 0) === 0);
  return (p.colors ?? []).every(c => (c.sizes ?? []).every(s => s.stock === 0));
}

// Agotado: check manual de Nando (outOfStock) o detección automática por stock real en 0.
export function isSoldOut(p: Product): boolean {
  return p.outOfStock === true || isStockDepleted(p);
}

// Texto a mostrar en lugar del precio, según el tipo de producto.
export function soldOutLabel(p: Product): string {
  return p.stockType === 'unique' ? 'Sold Out' : 'Out of Stock';
}
