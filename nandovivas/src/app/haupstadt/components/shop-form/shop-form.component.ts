import { Component, ElementRef, HostListener, inject, OnInit, signal, ViewChild } from '@angular/core';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, take } from 'rxjs';
import { ProductsService } from '../../../services/products.service';
import { StorageService } from '../../services/storage.service';
import { ProductColor } from '../../../interfaces/product';
import { sanitizeRichText } from '../../../shared/rich-text-utils';

interface SizeEntry { label: string; stock: number; }
interface ColorEntry {
  name: string; hex: string;
  imageUrl: string; imagePreview: string; file: File | null;
  stock: number; sizes: SizeEntry[];
}

@Component({
  selector: 'app-shop-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './shop-form.component.html',
  styleUrl: './shop-form.component.css'
})
export class ShopFormComponent implements OnInit, PantallaConCambios {
  // ── Cambios sin guardar ───────────────────────────────────────────────────

  /** Reactive Forms ya lleva la cuenta: `dirty` se enciende al primer cambio
   *  del usuario y lo apaga `markAsPristine()` al guardar. */
  hayCambios(): boolean {
    return this.form.dirty;
  }

  /** Cerrar la pestaña o recargar no pasa por el router; solo lo frena esto. */
  @HostListener('window:beforeunload', ['$event'])
  avisarAlCerrar(evento: BeforeUnloadEvent): void {
    if (!this.hayCambios()) return;
    evento.preventDefault();
    evento.returnValue = '';
  }

  private fb             = inject(FormBuilder);
  private route          = inject(ActivatedRoute);
  private router         = inject(Router);
  private productsService = inject(ProductsService);
  private storageService  = inject(StorageService);

  // Los editores no leen el formulario solos: hay que escribirles el contenido.
  // Se hace cuando aparecen en pantalla. Antes se hacía con un `setTimeout`, que
  // en la web publicada se adelantaba al repintado y los dejaba vacíos.
  @ViewChild('descEditor') set descEditor(editor: ElementRef<HTMLDivElement> | undefined) {
    this.pintarEditor(editor, this.form.value.description);
  }
  @ViewChild('detailsEditor') set detailsEditor(editor: ElementRef<HTMLDivElement> | undefined) {
    this.pintarEditor(editor, this.form.value.details);
  }

  editId: string | null = null;
  isEditMode   = false;
  // Señal, y no una variable normal: Firestore puede contestar sin que Angular se
  // entere, y la pantalla se quedaba en «Cargando…» con el dato ya recibido.
  isLoading    = signal(false);
  isSaving     = false;
  confirmingDelete = false;

  slugManuallyEdited = false;
  slugConflict   = signal<string | null>(null);
  isCheckingSlug = signal(false);
  private slugCheckTimeout: any = null;

  categories = toSignal(
    this.productsService.getShopSettings().pipe(map(s => s?.categories ?? [])),
    { initialValue: [] as string[] }
  );

  coverFile    : File | null = null;
  coverPreview = signal<string | null>(null);

  galleryFiles    : File[] = [];
  galleryPreviews = signal<{ url: string; isExisting: boolean }[]>([]);

  sizes : SizeEntry[]  = [];
  colors: ColorEntry[] = [];

  form = this.fb.group({
    name:        ['', Validators.required],
    slug:        [''],
    price:       [null as number | null, [Validators.required, Validators.min(0)]],
    category:    [''],
    order:       [null as number | null],
    active:      [false],
    hasSizes:    [false],
    hasColors:   [false],
    stock:       [null as number | null],
    altText:          [''],
    shortDescription: [''],
    description:      [''],
    details:          [''],
    stockType:        ['restockable'],
    outOfStock:       [false],
  });

  get hasSizes():  boolean { return !!this.form.get('hasSizes')?.value;  }
  get hasColors(): boolean { return !!this.form.get('hasColors')?.value; }

  ngOnInit() {
    this.editId     = this.route.snapshot.paramMap.get('id');
    this.isEditMode = !!this.editId;

    this.form.get('name')!.valueChanges.subscribe(name => {
      if (!this.slugManuallyEdited) {
        const generated = ProductsService.generateSlug(name ?? '');
        this.form.get('slug')!.setValue(generated, { emitEvent: false });
        this.scheduleSlugCheck(generated);
      }
    });

    if (this.isEditMode && this.editId) {
      this.isLoading.set(true);
      this.productsService.getProductById(this.editId).pipe(take(1)).subscribe(product => {
        if (product) {
          this.form.patchValue({
            name:        product.name,
            slug:        product.slug ?? '',
            price:       product.price,
            category:    product.category,
            order:       product.order ?? null,
            active:      product.active,
            hasSizes:    product.hasSizes,
            hasColors:   product.hasColors,
            stock:       product.stock ?? null,
            altText:          product.altText ?? '',
            shortDescription: product.shortDescription ?? '',
            description:      product.description ?? '',
            details:          product.details ?? '',
            stockType:        product.stockType ?? 'restockable',
            outOfStock:       product.outOfStock ?? false,
          });
          if (product.slug) {
            this.slugManuallyEdited = true;
            this.scheduleSlugCheck(product.slug);
          }
          if (product.image) this.coverPreview.set(product.image);
          if (product.images?.length) {
            this.galleryPreviews.set(product.images.map(url => ({ url, isExisting: true })));
          }
          if (product.sizes?.length) {
            this.sizes = product.sizes.map(s => ({ label: s.label, stock: s.stock }));
          }
          if (product.colors?.length) {
            this.colors = product.colors.map(c => ({
              name: c.name, hex: c.hex ?? '#000000',
              imageUrl: c.image, imagePreview: c.image, file: null,
              stock: c.stock ?? 0,
              sizes: (c.sizes ?? []).map(s => ({ label: s.label, stock: s.stock })),
            }));
          }
        }
        this.isLoading.set(false);
      });
    }
  }

  onSlugInput(value: string): void {
    this.slugManuallyEdited = true;
    this.scheduleSlugCheck(value);
  }

  private scheduleSlugCheck(slug: string): void {
    clearTimeout(this.slugCheckTimeout);
    this.slugConflict.set(null);
    if (!slug) { this.isCheckingSlug.set(false); return; }
    this.isCheckingSlug.set(true);
    this.slugCheckTimeout = setTimeout(async () => {
      const conflict = await this.productsService.checkSlugExists(slug, this.editId ?? undefined);
      this.slugConflict.set(conflict);
      this.isCheckingSlug.set(false);
    }, 500);
  }

  /** Un editor vacío se deja sin tocar: así sigue enseñando su texto de ayuda. */
  private pintarEditor(editor: ElementRef<HTMLDivElement> | undefined, texto: string | null | undefined): void {
    if (editor && texto) editor.nativeElement.innerHTML = this.toEditorHtml(texto);
  }

  private toEditorHtml(text: string): string {
    if (/<[a-z][\s\S]*>/i.test(text)) return text;
    return text.split(/\n\n+/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  }

  /**
   * Al pegar en los editores, el navegador arrastra el marcado de origen (Word,
   * webs...): tipografías, tamaños y colores ajenos al diseño del sitio. Se
   * intercepta el pegado y solo se inserta lo permitido: negrita, cursiva,
   * subrayado y separación en párrafos. El espaciado lo decide el CSS del sitio.
   */
  onPaste(event: ClipboardEvent, editor: HTMLDivElement, campo: 'description' | 'details'): void {
    event.preventDefault();
    const datos = event.clipboardData;
    if (!datos) return;

    const html = datos.getData('text/html');
    const origen = html || this.textoPlanoAHtml(datos.getData('text/plain'));
    document.execCommand('insertHTML', false, sanitizeRichText(origen));

    this.form.patchValue({ [campo]: editor.innerHTML });
    this.form.markAsDirty();
  }

  private textoPlanoAHtml(texto: string): string {
    const escapado = (texto ?? '').replace(/[<>&]/g, c =>
      c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;');
    return escapado.split(/\n\n+/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  }

  format(event: MouseEvent, command: string): void {
    event.preventDefault();
    document.execCommand(command, false);
  }

  onCoverSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.coverFile = file;
    this.form.markAsDirty();
    const reader = new FileReader();
    reader.onload = () => this.coverPreview.set(reader.result as string);
    reader.readAsDataURL(file);
    (event.target as HTMLInputElement).value = '';
  }

  onGallerySelected(event: Event) {
    const files = Array.from((event.target as HTMLInputElement).files ?? []);
    if (!files.length) return;
    this.galleryFiles.push(...files);
    this.form.markAsDirty();
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => this.galleryPreviews.update(p => [...p, { url: reader.result as string, isExisting: false }]);
      reader.readAsDataURL(file);
    });
    (event.target as HTMLInputElement).value = '';
  }

  removeGalleryImage(index: number) {
    this.form.markAsDirty();
    const preview = this.galleryPreviews()[index];
    if (!preview.isExisting) {
      const newFileIdx = this.galleryPreviews().slice(0, index).filter(p => !p.isExisting).length;
      this.galleryFiles.splice(newFileIdx, 1);
    }
    this.galleryPreviews.update(p => p.filter((_, i) => i !== index));
  }

  addSize()             { this.sizes = [...this.sizes, { label: '', stock: 0 }]; this.form.markAsDirty(); }
  removeSize(i: number) { this.sizes = this.sizes.filter((_, idx) => idx !== i); this.form.markAsDirty(); }

  addColor() {
    this.colors = [...this.colors, {
      name: '', hex: '#000000', imageUrl: '', imagePreview: '', file: null, stock: 0, sizes: [],
    }];
    this.form.markAsDirty();
  }
  removeColor(i: number) { this.colors = this.colors.filter((_, idx) => idx !== i); this.form.markAsDirty(); }

  onColorImageSelected(event: Event, ci: number) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.colors[ci] = { ...this.colors[ci], file };
    this.form.markAsDirty();
    const reader = new FileReader();
    reader.onload = () => {
      this.colors[ci] = { ...this.colors[ci], imagePreview: reader.result as string };
      this.colors = [...this.colors];
    };
    reader.readAsDataURL(file);
    (event.target as HTMLInputElement).value = '';
  }

  addSizeToColor(ci: number) {
    this.colors[ci] = { ...this.colors[ci], sizes: [...this.colors[ci].sizes, { label: '', stock: 0 }] };
    this.colors = [...this.colors];
    this.form.markAsDirty();
  }
  removeSizeFromColor(ci: number, si: number) {
    this.colors[ci] = { ...this.colors[ci], sizes: this.colors[ci].sizes.filter((_, i) => i !== si) };
    this.colors = [...this.colors];
    this.form.markAsDirty();
  }

  requestDelete()  { this.confirmingDelete = true;  }
  cancelDelete()   { this.confirmingDelete = false; }
  async confirmDelete() {
    if (!this.editId) return;
    await this.productsService.deleteProduct(this.editId);
    this.form.markAsPristine();   // ya no hay producto que guardar
    this.router.navigate(['/haupstadt/shop']);
  }

  async save() {
    if (this.form.invalid) return;
    if (this.slugConflict()) { alert('El slug ya está en uso. Edítalo antes de guardar.'); return; }
    if (!this.isEditMode && !this.coverFile) { alert('Selecciona una imagen de portada.'); return; }

    this.isSaving = true;
    try {
      const productId = this.editId ?? `tmp_${Date.now()}`;

      let coverUrl = this.coverPreview() ?? '';
      if (this.coverFile) {
        coverUrl = await this.storageService.uploadMedia(
          `products/${productId}/cover/${Date.now()}_${this.coverFile.name}`, this.coverFile
        );
      }

      const existingGallery = this.galleryPreviews().filter(p => p.isExisting).map(p => p.url);
      const newGallery: string[] = [];
      for (const file of this.galleryFiles) {
        const url = await this.storageService.uploadMedia(
          `products/${productId}/gallery/${Date.now()}_${file.name}`, file
        );
        newGallery.push(url);
      }

      const colorsData: ProductColor[] = [];
      if (this.hasColors) {
        for (let i = 0; i < this.colors.length; i++) {
          const c = this.colors[i];
          let imageUrl = c.imageUrl;
          if (c.file) {
            imageUrl = await this.storageService.uploadMedia(
              `products/${productId}/colors/${i}_${Date.now()}_${c.file.name}`, c.file
            );
          }
          const entry: ProductColor = { name: c.name, hex: c.hex, image: imageUrl };
          if (this.hasSizes) {
            entry.sizes = c.sizes.map(s => ({ label: s.label, stock: s.stock }));
          } else {
            entry.stock = c.stock;
          }
          colorsData.push(entry);
        }
      }

      const v = this.form.value;
      const data: any = {
        name:        v.name!,
        slug:        v.slug ?? '',
        price:       Number(v.price!),
        category:    v.category ?? '',
        active:      v.active ?? true,
        image:       coverUrl,
        images:      [...existingGallery, ...newGallery],
        altText:          v.altText ?? '',
        shortDescription: v.shortDescription ?? '',
        hasSizes:         v.hasSizes ?? false,
        hasColors:        v.hasColors ?? false,
        description:      v.description ?? '',
        details:          v.details ?? '',
        stockType:        v.stockType ?? 'restockable',
        outOfStock:       v.outOfStock ?? false,
      };
      if (v.order != null) data['order'] = v.order;

      if (!this.hasSizes && !this.hasColors) {
        data['stock'] = v.stock ?? 0;
      } else if (this.hasSizes && !this.hasColors) {
        data['sizes'] = this.sizes.map(s => ({ label: s.label, stock: s.stock }));
      } else {
        data['colors'] = colorsData;
      }

      if (this.isEditMode && this.editId) {
        await this.productsService.updateProduct(this.editId, data);
        // Sin esto el formulario sigue «sucio» y el guardia avisaría de
        // cambios sin guardar justo DESPUÉS de haber guardado bien.
        this.form.markAsPristine();
        this.router.navigate(['/haupstadt/shop']);
      } else {
        const newId = await this.productsService.createProduct(data);
        this.form.markAsPristine();
        this.router.navigate(['/haupstadt/shop', newId]);
      }
    } catch (err: any) {
      console.error('Error al guardar:', err);
      alert('Error al guardar. Inténtalo de nuevo.');
    } finally {
      this.isSaving = false;
    }
  }
}
