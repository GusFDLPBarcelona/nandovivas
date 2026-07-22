import {
  Component, OnInit, ElementRef, ViewChild,
  inject, signal, computed, HostListener,
  Injector, afterNextRender
} from '@angular/core';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { map } from 'rxjs';
import { ProductsService } from '../../services/products.service';
import { Product } from '../../interfaces/product';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-shop',
  standalone: true,
  imports: [RouterModule, CommonModule],
  templateUrl: './shop.component.html',
  styleUrls: ['./shop.component.css']
})
export class ShopComponent implements OnInit {
  private productsService = inject(ProductsService);
  private route           = inject(ActivatedRoute);
  private titleService    = inject(Title);
  private injector        = inject(Injector);

  @ViewChild('gridContainer', { read: ElementRef }) gridContainer!: ElementRef;

  products       = signal<Product[]>([]);
  activeCategory = signal('All');
  categories     = signal<string[]>(['All']);
  isMobile       = signal(window.innerWidth <= 767);

  filteredProducts = computed(() => {
    const cat = this.activeCategory();
    return this.products().filter(p => cat === 'All' || p.category === cat);
  });

  ngOnInit(): void {
    this.titleService.setTitle('Shop — Nando Vivas');

    // Restore filter before data loads so computed is correct immediately
    const categoryParam = this.route.snapshot.queryParamMap.get('category');
    const saved = sessionStorage.getItem('shopFilter');
    const target = categoryParam || saved;
    if (target) this.activeCategory.set(target);

    this.productsService.getShopSettings().pipe(
      map(s => ['All', ...(s?.categories ?? [])])
    ).subscribe(cats => this.categories.set(cats));

    this.productsService.getProducts().pipe(
      map(ps =>
        ps
          .filter(p => p.active)
          .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
      )
    ).subscribe(products => this.products.set(products));
  }

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile.set(window.innerWidth <= 767);
  }

  setActiveCategory(category: string): void {
    this.activeCategory.set(category);
    afterNextRender(() => {
      this.scrollGridIntoView();
    }, { injector: this.injector });
  }

  setActiveCategoryMobile(category: string): void {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.activeCategory.set(category);
      });
    });
  }

  isUniqueSoldOut(p: Product): boolean {
    if (p.stockType !== 'unique') return false;
    if (!p.hasColors && !p.hasSizes) return (p.stock ?? 0) === 0;
    if (p.hasSizes && !p.hasColors) return (p.sizes ?? []).every(s => s.stock === 0);
    if (p.hasColors && !p.hasSizes) return (p.colors ?? []).every(c => (c.stock ?? 0) === 0);
    return (p.colors ?? []).every(c => (c.sizes ?? []).every(s => s.stock === 0));
  }

  saveFilter(): void {
    if (this.activeCategory() !== 'All') {
      sessionStorage.setItem('shopFilter', this.activeCategory());
    } else {
      sessionStorage.removeItem('shopFilter');
    }
  }

  private scrollGridIntoView(): void {
    const gridEl: HTMLElement | null = this.gridContainer?.nativeElement ?? null;
    if (!gridEl) return;
    const offset = this.computeStickyOffset();
    gridEl.style.scrollMarginTop = `${offset}px`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        gridEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  private computeStickyOffset(): number {
    const h = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return 0;
      const s = window.getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') return 0;
      return el.getBoundingClientRect().height;
    };
    return Math.round(h('.shop-filters-bg') + h('.filters-horizontal'));
  }
}
