import { Component, OnInit, OnDestroy, AfterViewInit, ElementRef, ViewChild, HostListener, inject, signal, computed, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title, Meta } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { Product, ProductColor, ProductSize, CartItem } from '../../interfaces/product';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductsService } from '../../services/products.service';
import { CartService } from '../../services/cart.service';
import { ToastService } from '../../services/toast.service';
import { isSoldOut, soldOutLabel } from '../../shared/product-utils';

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.css'],
})
export class ProductDetailComponent implements OnInit, OnDestroy, AfterViewInit {
  private route        = inject(ActivatedRoute);
  private router       = inject(Router);
  private titleService = inject(Title);
  private metaService  = inject(Meta);
  private products     = inject(ProductsService);
  private destroyRef   = inject(DestroyRef);
  readonly cartService = inject(CartService);
  private toastService = inject(ToastService);

  @ViewChild('thumbStrip') thumbStripRef?: ElementRef<HTMLDivElement>;
  @ViewChild('infoCol') infoColRef?: ElementRef<HTMLDivElement>;

  product = signal<Product | null>(null);

  mainImage      = signal('');
  selectedColor  = signal<string | null>(null);
  selectedSize   = signal<string | null>(null);
  quantity       = signal(1);
  showSizeError  = signal(false);
  // Producto borrado de Firestore o desactivado desde Haupstadt. No vacia la
  // ficha --el cliente se quedaria mirando un hueco-- pero bloquea la compra.
  retirado       = signal(false);
  // Se agoto MIENTRAS el cliente miraba la ficha. Distinto de llegar y
  // encontrarlo agotado: ahi vio el boton activo y hay que explicarle el cambio.
  agotadoEnVisita = signal(false);
  thumbsOverflow = signal(false);

  backQueryParams = computed(() => {
    const saved = sessionStorage.getItem('shopFilter');
    return saved ? { category: saved } : {};
  });

  allImages = computed(() => {
    const p = this.product();
    if (!p) return [];
    return [p.image, ...(p.images ?? [])].filter(Boolean);
  });

  availableSizes = computed((): ProductSize[] => {
    const p = this.product();
    if (!p) return [];
    if (p.hasColors && p.colors) {
      const col = p.colors.find(c => c.name === this.selectedColor());
      return col?.sizes ?? [];
    }
    return p.sizes ?? [];
  });

  // Texto "Sold Out" / "Out of Stock" según el tipo de producto, para el aviso junto al selector de cantidad.
  soldOutText = computed((): string => {
    const p = this.product();
    return p ? soldOutLabel(p) : '';
  });

  maxStock = computed((): number => {
    const p = this.product();
    if (!p) return 0;
    if (p.outOfStock) return 0; // check manual: fuerza stock 0 sin importar los números reales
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
    const p = this.product();
    if (!p) return 0;
    const item = this.cartService.cart().find(
      i => i.productId === p.id &&
           i.size === (this.selectedSize() ?? undefined) &&
           i.color === (this.selectedColor() ?? undefined)
    );
    return item?.quantity ?? 0;
  });

  isStockZero = computed((): boolean => {
    const p = this.product();
    if (!p) return false;
    // Agotado en todas las combinaciones o marcado a mano: no hace falta esperar a que se elija talla/color.
    if (isSoldOut(p)) return true;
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
    const p = this.product();
    if (!p) return false;
    if (this.retirado()) return false;
    if (isSoldOut(p)) return false; // agotado en todas las combinaciones o marcado a mano
    if (p.hasColors && !this.selectedColor()) return false;
    // si falta talla el botón sigue clicable — el click muestra el error inline
    if (p.hasSizes && !this.selectedSize()) return true;
    return this.maxStock() > 0 && !this.alreadyAtMax();
  });

  /**
   * Buy now NO comparte interruptor con Add to Cart, porque no son la misma
   * intencion.
   *
   * «Add to Cart» significa «anade mas», y se apaga con razon cuando ya tienes
   * todo el stock disponible. «Buy now» significa «llevame a pagar esto» — y eso
   * sigue teniendo sentido justo cuando ya lo tienes todo en el carrito. Al
   * compartir condicion, el cliente que mas cerca estaba de comprar se quedaba
   * sin salida: ambos botones apagados y solo un enlace pequeno para avanzar.
   */
  buyNowEnabled = computed((): boolean => {
    const p = this.product();
    if (!p) return false;
    if (this.retirado()) return false;
    if (this.addToCartEnabled()) return true;
    // No queda nada que anadir, pero ya lo tiene: el boton sigue sirviendo.
    return this.cartQtyForSelection() > 0;
  });

  canAddToCart = computed((): boolean => {
    const p = this.product();
    if (!p) return false;
    if (this.retirado()) return false;
    if (p.hasColors && !this.selectedColor()) return false;
    if (p.hasSizes && !this.selectedSize()) return false;
    return this.maxStock() > 0;
  });

  formattedDescription = computed(() => {
    const desc = this.product()?.description ?? '';
    if (!desc) return '';
    if (/<[a-z][\s\S]*>/i.test(desc)) return desc;
    return desc.replace(/\n/g, '<br>');
  });

  // Los detalles técnicos viven en su propio campo; el encabezado "Details:"
  // lo pone la plantilla, no el texto guardado.
  formattedDetails = computed(() => {
    const det = this.product()?.details ?? '';
    if (!det) return '';
    return /<[a-z][\s\S]*>/i.test(det) ? det : det.replace(/\n/g, '<br>');
  });

  ngOnInit(): void {
    setTimeout(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      // La columna de info tiene su propio scroll interno (independiente del de la página)
      if (this.infoColRef) this.infoColRef.nativeElement.scrollTop = 0;
    }, 0);

    // El resolver da el primer valor al instante; el signal permite que la
    // escucha viva de Firestore lo sustituya despues sin recargar la pagina.
    const p: Product | null = this.route.snapshot.data['product'] ?? null;
    this.product.set(p);
    if (!p) return;

    this.mainImage.set(p.image);

    // A partir de aqui la ficha queda VIVA. Firestore avisa de cada cambio del
    // documento --stock sobre todo, pero tambien precio o imagenes-- y la
    // plantilla se repinta sola, sin que el cliente recargue.
    //
    // El resolver ya dio el primer valor, asi que esto releva a una ficha ya
    // pintada y no hay parpadeo. La suscripcion se corta sola al salir de la
    // ruta gracias a takeUntilDestroyed: sin eso quedaria una conexion abierta
    // con Firestore por cada producto visitado.
    this.products.getProductById(p.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(fresco => {
        // Vacio = el documento ya no existe. Se conserva lo ultimo conocido en
        // pantalla y solo se bloquea la compra.
        if (!fresco) { this.retirado.set(true); return; }

        // `active: false` es Nando retirandolo de la venta desde Haupstadt. La
        // rejilla de la tienda ya filtraba por ahi; la ficha no lo miraba, asi
        // que por su enlace directo se seguia pudiendo comprar.
        // Se mide ANTES de sustituir el producto: es la unica forma de saber
        // si lo que el cliente tenia elegido acaba de quedarse a cero.
        const stockAntes = this.maxStock();

        this.retirado.set(fresco.active === false);
        this.product.set(fresco);
        this.ajustarSeleccion(stockAntes);
      });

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

  ngAfterViewInit(): void {
    // esperar al primer render de las miniaturas para medir si sobran
    setTimeout(() => this.checkThumbsOverflow(), 0);
  }

  ngOnDestroy(): void {
    this.titleService.setTitle('Nando Vivas');
    this.metaService.updateTag({ name: 'description', content: 'Graphic design, illustration, and art direction by Nando Vivas.' });
    this.metaService.updateTag({ property: 'og:title', content: 'Nando Vivas' });
    this.metaService.updateTag({ property: 'og:description', content: 'Graphic design, illustration, and art direction by Nando Vivas.' });
  }

  /**
   * Pone al dia lo que el cliente tenia elegido cuando llegan datos nuevos.
   *
   * Hace falta porque `quantity` es un signal independiente que nadie recalcula:
   * si tenia 3 elegidas y el stock cae a 1, se quedaria en 3 y el carrito la
   * aceptaria --`cart.service.ts` no recorta al anadir algo que aun no estaba--
   * para que el servidor la rechazara al cobrar. Mejor avisar aqui.
   */
  private ajustarSeleccion(stockAntes: number): void {
    const stockAhora = this.maxStock();

    // Solo se llama desde la escucha de Firestore, nunca al cambiar de talla o
    // color: asi un salto de L (con stock) a M (agotada de siempre) no se
    // confunde con una venta recien ocurrida.
    if (stockAntes > 0 && stockAhora === 0) this.agotadoEnVisita.set(true);
    else if (stockAhora > 0) this.agotadoEnVisita.set(false); // repuesto

    const disponible = stockAhora - this.cartQtyForSelection();

    if (this.quantity() > disponible && disponible >= 1) {
      this.quantity.set(disponible);
      this.toastService.showInfo(
        disponible === 1
          ? 'Only 1 left — we adjusted your quantity.'
          : `Only ${disponible} left — we adjusted your quantity.`
      );
    } else if (disponible < 1 && this.quantity() > 1) {
      // Sin nada disponible la cantidad vuelve a 1. No se avisa: el bloque de
      // avisos junto al selector ya explica que esta agotado.
      this.quantity.set(1);
    }

    // La foto que estaba mirando puede haber desaparecido de la galeria.
    const imagenes = this.allImages();
    if (imagenes.length && !imagenes.includes(this.mainImage())) {
      this.mainImage.set(imagenes[0]);
    }
  }

  setMainImage(url: string): void {
    this.mainImage.set(url);
  }

  private checkThumbsOverflow(): void {
    const el = this.thumbStripRef?.nativeElement;
    if (!el) return;
    this.thumbsOverflow.set(el.scrollWidth > el.clientWidth + 1);
  }

  scrollThumbs(direction: 1 | -1): void {
    const el = this.thumbStripRef?.nativeElement;
    if (!el) return;
    const thumbStep = 90 + 8; // ancho de miniatura + gap
    el.scrollBy({ left: direction * thumbStep, behavior: 'smooth' });
  }

  @HostListener('window:keydown', ['$event'])
  handleThumbsKeyboard(event: KeyboardEvent): void {
    if (!this.thumbsOverflow()) return;
    if (event.key === 'ArrowLeft') this.scrollThumbs(-1);
    else if (event.key === 'ArrowRight') this.scrollThumbs(1);
  }

  selectColor(color: ProductColor): void {
    this.selectedColor.set(color.name);
    this.selectedSize.set(null);
    this.showSizeError.set(false);
    this.agotadoEnVisita.set(false);
    this.mainImage.set(color.image || this.product()!.image);
    this.quantity.set(1);
  }

  selectSize(label: string): void {
    this.selectedSize.set(label);
    this.showSizeError.set(false);
    this.agotadoEnVisita.set(false);
    this.quantity.set(1);
  }

  incrementQty(): void {
    // El tope puede salir NEGATIVO si el carrito ya tiene mas unidades de las
    // que quedan --posible desde que el stock cambia en vivo y el carrito no se
    // entera--. Hoy el boton + ya esta deshabilitado en ese caso, pero el
    // Math.max evita que la funcion dependa de que la plantilla la proteja.
    const remaining = Math.max(1, this.maxStock() - this.cartQtyForSelection());
    this.quantity.update(q => Math.min(q + 1, remaining));
  }

  decrementQty(): void {
    this.quantity.update(q => Math.max(1, q - 1));
  }

  addToCart(): void {
    const p = this.product();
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
    const p = this.product();
    if (!p) return;
    if (p.hasSizes && !this.selectedSize()) {
      this.showSizeError.set(true);
      return;
    }

    // Si no cabe nada mas pero ya lo tiene en el carrito, la intencion no
    // cambia: quiere pagar. Se le lleva al carrito sin anadir nada.
    if (!this.canAddToCart()) {
      if (this.cartQtyForSelection() > 0) this.router.navigate(['/cart']);
      return;
    }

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
