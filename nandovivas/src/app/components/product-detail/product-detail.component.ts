import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title, Meta } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { Product, ProductColor, ProductSize, CartItem } from '../../interfaces/product';
import { CartService } from '../../services/cart.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.css'],
})
export class ProductDetailComponent implements OnInit, OnDestroy {
  private route        = inject(ActivatedRoute);
  private router       = inject(Router);
  private titleService = inject(Title);
  private metaService  = inject(Meta);
  readonly cartService = inject(CartService);
  private toastService = inject(ToastService);

  product: Product | null = null;

  mainImage      = signal('');
  selectedColor  = signal<string | null>(null);
  selectedSize   = signal<string | null>(null);
  quantity       = signal(1);
  showSizeError  = signal(false);

  backQueryParams = computed(() => {
    const saved = sessionStorage.getItem('shopFilter');
    return saved ? { category: saved } : {};
  });

  allImages = computed(() => {
    const p = this.product;
    if (!p) return [];
    return [p.image, ...(p.images ?? [])].filter(Boolean);
  });

  availableSizes = computed((): ProductSize[] => {
    const p = this.product;
    if (!p) return [];
    if (p.hasColors && p.colors) {
      const col = p.colors.find(c => c.name === this.selectedColor());
      return col?.sizes ?? [];
    }
    return p.sizes ?? [];
  });

  maxStock = computed((): number => {
    const p = this.product;
    if (!p) return 0;
    if (!p.hasColors && !p.hasSizes) return p.stock ?? 0;
    if (p.hasSizes && !p.hasColors) {
      return p.sizes?.find(s => s.label === this.selectedSize())?.stock ?? 0;
    }
    if (p.hasColors && !p.hasSizes) {
      return p.colors?.find(c => c.name === this.selectedColor())?.stock ?? 0;
    }
    const col = p.colors?.find(c => c.name === this.selectedColor());
    return col?.sizes?.find(s => s.label === this.selectedSize())?.stock ?? 0;
  });

  cartQtyForSelection = computed((): number => {
    const p = this.product;
    if (!p) return 0;
    const item = this.cartService.cart().find(
      i => i.productId === p.id &&
           i.size === (this.selectedSize() ?? undefined) &&
           i.color === (this.selectedColor() ?? undefined)
    );
    return item?.quantity ?? 0;
  });

  isStockZero = computed((): boolean => {
    const p = this.product;
    if (!p) return false;
    if (p.hasColors && !this.selectedColor()) return false;
    if (p.hasSizes && !this.selectedSize()) return false;
    return this.maxStock() === 0;
  });

  alreadyAtMax = computed((): boolean => {
    if (!this.canAddToCart()) return false;
    return this.cartQtyForSelection() >= this.maxStock();
  });

  atQtyMax = computed((): boolean => {
    if (this.isStockZero() || this.alreadyAtMax()) return false;
    const remaining = this.maxStock() - this.cartQtyForSelection();
    return remaining > 0 && this.quantity() >= remaining;
  });

  addToCartEnabled = computed((): boolean => {
    const p = this.product;
    if (!p) return false;
    if (p.hasColors && !this.selectedColor()) return false;
    // si falta talla el botón sigue clicable — el click muestra el error inline
    if (p.hasSizes && !this.selectedSize()) return true;
    return this.maxStock() > 0 && !this.alreadyAtMax();
  });

  canAddToCart = computed((): boolean => {
    const p = this.product;
    if (!p) return false;
    if (p.hasColors && !this.selectedColor()) return false;
    if (p.hasSizes && !this.selectedSize()) return false;
    return this.maxStock() > 0;
  });

  formattedDescription = computed(() => {
    const desc = this.product?.description ?? '';
    if (!desc) return '';
    if (/<[a-z][\s\S]*>/i.test(desc)) return desc;
    return desc.replace(/\n/g, '<br>');
  });

  ngOnInit(): void {
    this.product = this.route.snapshot.data['product'] ?? null;
    if (!this.product) return;

    const p = this.product;
    this.mainImage.set(p.image);

    if (p.hasColors && p.colors?.length) {
      this.selectColor(p.colors[0]);
    }

    const descText = p.shortDescription || this.stripHtml(p.description).substring(0, 160);
    this.titleService.setTitle(`${p.name} — Nando Vivas Shop`);
    this.metaService.updateTag({ name: 'description', content: descText });
    this.metaService.updateTag({ property: 'og:title', content: `${p.name} — Nando Vivas` });
    this.metaService.updateTag({ property: 'og:description', content: descText });
    this.metaService.updateTag({ property: 'og:image', content: p.image });
  }

  ngOnDestroy(): void {
    this.titleService.setTitle('Nando Vivas');
    this.metaService.updateTag({ name: 'description', content: 'Graphic design, illustration, and art direction by Nando Vivas.' });
    this.metaService.updateTag({ property: 'og:title', content: 'Nando Vivas' });
    this.metaService.updateTag({ property: 'og:description', content: 'Graphic design, illustration, and art direction by Nando Vivas.' });
  }

  setMainImage(url: string): void {
    this.mainImage.set(url);
  }

  selectColor(color: ProductColor): void {
    this.selectedColor.set(color.name);
    this.selectedSize.set(null);
    this.showSizeError.set(false);
    this.mainImage.set(color.image || this.product!.image);
    this.quantity.set(1);
  }

  selectSize(label: string): void {
    this.selectedSize.set(label);
    this.showSizeError.set(false);
    this.quantity.set(1);
  }

  incrementQty(): void {
    const remaining = this.maxStock() - this.cartQtyForSelection();
    this.quantity.update(q => Math.min(q + 1, remaining));
  }

  decrementQty(): void {
    this.quantity.update(q => Math.max(1, q - 1));
  }

  addToCart(): void {
    const p = this.product;
    if (!p) return;
    if (p.hasSizes && !this.selectedSize()) {
      this.showSizeError.set(true);
      return;
    }
    if (!this.canAddToCart()) return;

    const col = p.hasColors ? p.colors?.find(c => c.name === this.selectedColor()) : undefined;

    const item: CartItem = {
      productId: p.id!,
      name:      p.name,
      price:     p.price,
      image:     col?.image || p.image,
      size:      this.selectedSize() ?? undefined,
      color:     this.selectedColor() ?? undefined,
      quantity:  this.quantity(),
      maxStock:  this.maxStock(),
    };

    const added = this.cartService.addItem(item);
    if (added) {
      this.toastService.showAddedToCart(
        this.cartService.itemCount(),
        () => this.router.navigate(['/cart'])
      );
      this.quantity.set(1);
    } else {
      this.toastService.showInfo('No more stock available for this item');
    }
  }

  buyNow(): void {
    const p = this.product;
    if (!p) return;
    if (p.hasSizes && !this.selectedSize()) {
      this.showSizeError.set(true);
      return;
    }
    if (!this.canAddToCart()) return;

    const col = p.hasColors ? p.colors?.find(c => c.name === this.selectedColor()) : undefined;

    this.cartService.addItem({
      productId: p.id!,
      name:      p.name,
      price:     p.price,
      image:     col?.image || p.image,
      size:      this.selectedSize() ?? undefined,
      color:     this.selectedColor() ?? undefined,
      quantity:  this.quantity(),
      maxStock:  this.maxStock(),
    });
    this.router.navigate(['/cart']);
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}
