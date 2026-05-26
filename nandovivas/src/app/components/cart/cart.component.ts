import { Component, inject, signal, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { CartService } from '../../services/cart.service';
import { CartItem } from '../../interfaces/product';

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './cart.component.html',
  styleUrls: ['./cart.component.css'],
})
export class CartComponent {
  readonly cartService = inject(CartService);

  readonly cart  = this.cartService.cart;
  readonly total = this.cartService.total;

  confirmingClear = signal(false);

  backQueryParams = computed(() => {
    const saved = sessionStorage.getItem('shopFilter');
    return saved ? { category: saved } : {};
  });

  increase(item: CartItem): void {
    this.cartService.updateQuantity(item.productId, item.size, item.color, item.quantity + 1);
  }

  decrease(item: CartItem): void {
    if (item.quantity > 1) {
      this.cartService.updateQuantity(item.productId, item.size, item.color, item.quantity - 1);
    } else {
      this.cartService.removeItem(item.productId, item.size, item.color);
    }
  }

  requestClear(): void  { this.confirmingClear.set(true); }
  cancelClear(): void   { this.confirmingClear.set(false); }
  executeClear(): void  { this.cartService.clear(); this.confirmingClear.set(false); }

  checkout(): void {
    // Fase 4 — Stripe
  }
}
