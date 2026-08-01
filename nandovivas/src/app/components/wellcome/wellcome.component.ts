import { Component, OnInit, HostListener, OnDestroy, signal, computed, ChangeDetectorRef, NgZone } from '@angular/core';
import { OwlOptions, CarouselModule } from 'ngx-owl-carousel-o';
import { ViewChild, ElementRef, inject } from '@angular/core';
import { CarouselComponent } from 'ngx-owl-carousel-o';
import { Title, Meta } from '@angular/platform-browser';
import { MatSnackBar } from '@angular/material/snack-bar';
import { WellcomeGalleryService } from '../../services/wellcome_gallery.service';
import { WellcomeGallery } from '../../interfaces/wellcome_gallery';

@Component({
  selector: 'app-wellcome',
  standalone: true,
  imports: [CarouselModule],
  templateUrl: './wellcome.component.html',
  styleUrls: ['./wellcome.component.css'],
})
export class WellcomeComponent implements OnInit, OnDestroy {
  private titleService = inject(Title);
  private metaService = inject(Meta);
  imagesGallery = signal<WellcomeGallery[]>([]);
  navVisible = signal(false);
  intervalId!: number;
  private hideNavTimer: ReturnType<typeof setTimeout> | null = null;
  @ViewChild('owlCarousel', { static: false }) owlCarousel!: CarouselComponent;
  @ViewChild('track', { static: false }) trackRef?: ElementRef<HTMLDivElement>;

  // Móvil/táctil: scroll nativo del navegador (inercia real). Escritorio: Owl Carousel sin cambios.
  isTouchDevice = signal(
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches
  );
  private currentIndex = 0;
  private nativeAutoplayTimer: ReturnType<typeof setInterval> | null = null;
  private userInteracting = false;
  private touchActive = false;
  private resumeAutoplayTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private removeScrollListeners: (() => void) | null = null;

  // Clon del último al principio y clon del primero al final: permite que el scroll nativo
  // "parezca" infinito. El salto entre clon y foto real ocurre en handleScrollSettled(), en silencio.
  loopImages = computed(() => {
    const imgs = this.imagesGallery();
    if (imgs.length === 0) return [];
    return [imgs[imgs.length - 1], ...imgs, imgs[0]];
  });

  carouselOptions: OwlOptions = {
    loop: true,
    margin: 0,
    nav: false,
    dots: false,
    autoplay: true,
    autoplayHoverPause: false,
    autoplayTimeout: 8000,
    smartSpeed: 600,
    autoplaySpeed: 600,
    items: 1,
    mouseDrag: false,
    touchDrag: true,
    responsive: {
      0: { items: 1 },
      600: { items: 1 },
      1000: { items: 1 }
    }
  };

  constructor(
    private wellcomeGalleryService: WellcomeGalleryService,
    private cdr: ChangeDetectorRef,
    private snackBar: MatSnackBar,
    private ngZone: NgZone
  ) {}

  ngOnInit() {
    this.titleService.setTitle('Nando Vivas — Graphic Designer, Barcelona');
    this.metaService.updateTag({ name: 'description', content: "Barcelona-based graphic designer, illustrator and design instructor. Branding, packaging, editorial and art direction. Let's talk." });
    this.metaService.updateTag({ property: 'og:title', content: 'Nando Vivas — Graphic Designer, Barcelona' });
    this.metaService.updateTag({ property: 'og:description', content: "Barcelona-based graphic designer, illustrator and design instructor. Branding, packaging, editorial and art direction. Let's talk." });
    this.loadGalleryItems();
  }

  ngOnDestroy() {
    clearInterval(this.intervalId);
    if (this.hideNavTimer) clearTimeout(this.hideNavTimer);
    if (this.resumeAutoplayTimer) clearTimeout(this.resumeAutoplayTimer);
    if (this.scrollSettleTimer) clearTimeout(this.scrollSettleTimer);
    this.removeScrollListeners?.();
    this.stopNativeAutoplay();
  }

  onMouseMove(): void {
    this.navVisible.set(true);
    if (this.hideNavTimer) clearTimeout(this.hideNavTimer);
    this.hideNavTimer = setTimeout(() => this.navVisible.set(false), 2000);
  }

  onMouseLeave(): void {
    if (this.hideNavTimer) clearTimeout(this.hideNavTimer);
    this.navVisible.set(false);
  }

  loadGalleryItems() {
    this.wellcomeGalleryService.getGalleryItems().subscribe({
      next: (data) => {
        if (!Array.isArray(data) || data.length === 0) return;
        const sorted = [...data].sort((a, b) => {
          if (a.order == null && b.order == null) return 0;
          if (a.order == null) return 1;
          if (b.order == null) return -1;
          return a.order - b.order;
        });
        this.imagesGallery.set(sorted);
        setTimeout(() => {
          this.cdr.detectChanges();
          if (this.isTouchDevice()) {
            this.scrollToIndex(1, false); // posición inicial: primera foto real (índice 0 es el clon del último)
            this.setupNativeScrollListeners();
            this.startNativeAutoplay();
          }
        }, 500);
      },
      error: () => {
        this.snackBar.open('Error al cargar las imágenes', 'Cerrar', {
          duration: 5000,
          horizontalPosition: 'center',
          verticalPosition: 'bottom',
          panelClass: ['snack-error']
        });
      }
    });
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboard(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') {
      this.previousSlide();
    } else if (event.key === 'ArrowRight') {
      this.nextSlide();
    }
  }

  nextSlide() {
    if (this.isTouchDevice()) {
      this.scrollToIndex(this.currentIndex + 1);
    } else if (this.owlCarousel && typeof this.owlCarousel.next === 'function') {
      this.owlCarousel.next();
    }
  }

  previousSlide() {
    if (this.isTouchDevice()) {
      this.scrollToIndex(this.currentIndex - 1);
    } else if (this.owlCarousel && typeof this.owlCarousel.prev === 'function') {
      this.owlCarousel.prev();
    }
  }

  // Los listeners de scroll se registran a mano (no con (scroll) en la plantilla) y fuera de
  // la zona de Angular: así cada fotograma del deslizado no dispara detección de cambios de
  // toda la app compitiendo por el mismo hilo que necesita el navegador para dibujar el gesto.
  private readonly supportsScrollEnd = typeof window !== 'undefined' && 'onscrollend' in window;

  private setupNativeScrollListeners(): void {
    const track = this.trackRef?.nativeElement;
    if (!track) return;
    this.ngZone.runOutsideAngular(() => {
      const onScroll = () => this.onNativeScroll();
      const onScrollEnd = () => this.handleScrollSettled();
      track.addEventListener('scroll', onScroll, { passive: true });
      track.addEventListener('scrollend', onScrollEnd, { passive: true });
      this.removeScrollListeners = () => {
        track.removeEventListener('scroll', onScroll);
        track.removeEventListener('scrollend', onScrollEnd);
      };
    });
  }

  // Lee la posición real del scroll nativo tras el gesto del usuario, para mantener sincronizado el índice interno (autoplay, flechas).
  private onNativeScroll(): void {
    const track = this.trackRef?.nativeElement;
    if (!track || track.clientWidth === 0) return;
    this.currentIndex = Math.round(track.scrollLeft / track.clientWidth);

    if (this.supportsScrollEnd) return;

    if (this.scrollSettleTimer) clearTimeout(this.scrollSettleTimer);
    this.scrollSettleTimer = setTimeout(() => this.handleScrollSettled(), 150);
  }

  // 'scrollend' avisa de que el navegador terminó de mover, pero justo en ese instante su
  // propio motor de scroll-snap puede seguir "cerrando" su animación interna — a más
  // velocidad de deslizamiento, más notorio. Esperamos dos fotogramas completos (doble rAF)
  // para intervenir solo cuando el navegador está de verdad en reposo, sin pisarle el pintado.
  private handleScrollSettled(): void {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => this.applyLoopCorrection());
    });
  }

  // Si el scroll terminó sobre uno de los clones de los extremos, saltamos sin animación
  // a la foto real equivalente — visualmente idéntica, así que el salto no se nota.
  // Nunca corregimos mientras el dedo sigue tocando: algunos navegadores avisan de "parón"
  // (scrollend) en mitad de un gesto largo, no solo al terminar de verdad.
  private applyLoopCorrection(): void {
    if (this.touchActive) return;

    const track = this.trackRef?.nativeElement;
    const realTotal = this.imagesGallery().length;
    if (!track || realTotal === 0 || track.clientWidth === 0) return;

    const idx = Math.round(track.scrollLeft / track.clientWidth);
    if (idx === 0) {
      this.scrollToIndex(realTotal, false); // clon del último -> último real
    } else if (idx === realTotal + 1) {
      this.scrollToIndex(1, false); // clon del primero -> primero real
    }
  }

  onUserInteractionStart(): void {
    this.touchActive = true;
    this.userInteracting = true;
    if (this.resumeAutoplayTimer) clearTimeout(this.resumeAutoplayTimer);
  }

  onUserInteractionEnd(): void {
    this.touchActive = false;
    if (this.resumeAutoplayTimer) clearTimeout(this.resumeAutoplayTimer);
    this.resumeAutoplayTimer = setTimeout(() => (this.userInteracting = false), 1000);
    // No corregimos aquí: en el instante de touchend el navegador aún no ha decidido el
    // destino final del gesto (eso depende de la velocidad de suelta, resuelta después).
    // Dejamos que 'scrollend' — que dispara cuando el navegador ya asentó de verdad,
    // con o sin inercia — sea la única fuente de verdad para handleScrollSettled().
  }

  private scrollToIndex(index: number, smooth = true): void {
    const track = this.trackRef?.nativeElement;
    const paddedTotal = this.imagesGallery().length + 2;
    if (!track || paddedTotal === 0) return;
    const clamped = Math.max(0, Math.min(index, paddedTotal - 1));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    this.currentIndex = clamped;
  }

  private startNativeAutoplay(): void {
    this.stopNativeAutoplay();
    this.nativeAutoplayTimer = setInterval(() => {
      if (!this.userInteracting) this.scrollToIndex(this.currentIndex + 1);
    }, 8000);
  }

  private stopNativeAutoplay(): void {
    if (this.nativeAutoplayTimer) clearInterval(this.nativeAutoplayTimer);
    this.nativeAutoplayTimer = null;
  }
}
