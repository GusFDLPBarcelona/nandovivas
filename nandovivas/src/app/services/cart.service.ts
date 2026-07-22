import { Injectable, signal, computed } from '@angular/core';
import { CartItem } from '../interfaces/product';

const STORAGE_KEY = 'nv_cart';

@Injectable({ providedIn: 'root' })
export class CartService {
  private items = signal<CartItem[]>(this.loadFromStorage());

  readonly cart      = this.items.asReadonly();
  readonly itemCount = computed(() => this.items().reduce((sum, i) => sum + i.quantity, 0));
  readonly total     = computed(() => this.items().reduce((sum, i) => sum + i.price * i.quantity, 0));

  addItem(incoming: CartItem): boolean {
    const current = this.items();
    const idx = current.findIndex(
      i => i.productId === incoming.productId &&
           i.size === incoming.size &&
           i.color === incoming.color
    );
    if (idx >= 0) {
      const existing = current[idx];
      const newQty = Math.min(existing.quantity + incoming.quantity, incoming.maxStock);
      if (newQty <= existing.quantity) return false;
      const updated = [...current];
      updated[idx] = { ...existing, quantity: newQty, maxStock: incoming.maxStock };
      this.persist(updated);
      return true;
    } else {
      this.persist([...current, incoming]);
      return true;
    }
  }

  updateQuantity(productId: string, size: string | undefined, color: string | undefined, qty: number): void {
    this.persist(
      this.items().map(i =>
        i.productId === productId && i.size === size && i.color === color
          ? { ...i, quantity: Math.max(1, Math.min(qty, i.maxStock)) }
          : i
      )
    );
  }

  removeItem(productId: string, size: string | undefined, color: string | undefined): void {
    this.persist(
      this.items().filter(i => !(i.productId === productId && i.size === size && i.color === color))
    );
  }

  clear(): void {
    this.persist([]);
  }

  private persist(items: CartItem[]): void {
    this.items.set(items);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch {}
  }

  private loadFromStorage(): CartItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }
}
