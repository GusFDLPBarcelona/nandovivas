import { Component, inject, signal, computed, HostListener } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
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
  private router = inject(Router);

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

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.confirmingClear()) this.confirmingClear.set(false);
  }

  requestClear(): void  { this.confirmingClear.set(true); }
  cancelClear(): void   { this.confirmingClear.set(false); }
  executeClear(): void  { this.cartService.clear(); this.confirmingClear.set(false); }

  checkout(): void {
    // Pasarela de pago pendiente — mientras tanto, aviso de "en construcción"
    this.router.navigate(['/checkout']);
  }
}
