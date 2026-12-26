import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { StorageService } from '../../services/storage.service';

@Component({
  selector: 'app-welcome-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './welcome-form.component.html',
  styleUrl: './welcome-form.component.css'
})
export class WelcomeFormComponent implements OnInit, PantallaConCambios {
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

  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private galleryService = inject(WellcomeGalleryService);
  private storageService = inject(StorageService);

  editId: string | null = null;
  isEditMode = false;
  // Señal, y no una variable normal: Firestore puede contestar sin que Angular se
  // entere, y la pantalla se quedaba en «Cargando…» con el dato ya recibido.
  isLoading = signal(false);
  isSaving = false;

  // Archivo seleccionado por el usuario (no forma parte del FormGroup)
  selectedFile: File | null = null;
  // URL para mostrar la preview — puede ser la actual de Firestore o un blob local
  previewUrl = signal<string | null>(null);
  // Valor del slider para el preview reactivo
  mobilePreviewX = signal<number>(50);

  form = this.fb.group({
    title: ['', Validators.required],
    client: [''],
    order: [null as number | null],
    mobile_position_x: [50]
  });

  ngOnInit() {
    this.editId = this.route.snapshot.paramMap.get('id');
    this.isEditMode = !!this.editId;

    if (this.isEditMode && this.editId) {
      this.isLoading.set(true);
      // Cargamos el item por ID y rellenamos el formulario
      this.galleryService.getGalleryItemById(this.editId).pipe(take(1)).subscribe(item => {
        if (item) {
          this.form.patchValue({
            title: item.title,
            client: item.client ?? '',
            order: item.order ?? null,
            mobile_position_x: item.mobile_position_x ?? 50
          });
          this.mobilePreviewX.set(item.mobile_position_x ?? 50);
          this.previewUrl.set(item.image_path);
        }
        this.isLoading.set(false);
      });
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.selectedFile = file;
    // La foto no forma parte del FormGroup, así que `dirty` no se enteraría
    // de que hay algo pendiente: elegir imagen y salir no avisaría de nada.
    this.form.markAsDirty();
    // Muestra preview local del archivo sin necesidad de subirlo aún
    const reader = new FileReader();
    reader.onload = () => this.previewUrl.set(reader.result as string);
    reader.readAsDataURL(file);
    input.value = '';
  }

  async save() {
    if (this.form.invalid) return;
    if (!this.isEditMode && !this.selectedFile) {
      alert('Selecciona una imagen.');
      return;
    }
    this.isSaving = true;

    try {
      // Si hay archivo nuevo, se sube a Storage y obtenemos la URL pública
      let imagePath = this.previewUrl() ?? '';
      if (this.selectedFile) {
        const filename = `${Date.now()}_${this.selectedFile.name}`;
        imagePath = await this.storageService.uploadMedia(`gallery/${filename}`, this.selectedFile);
      }

      // Solo incluimos 'order' si tiene valor (evitamos guardar null en Firestore)
      const data: Record<string, unknown> = {
        title: this.form.value.title!,
        client: this.form.value.client ?? '',
        image_path: imagePath,
        mobile_position_x: this.form.value.mobile_position_x ?? 50,
      };
      if (this.form.value.order != null) {
        data['order'] = this.form.value.order;
      }

      if (this.isEditMode && this.editId) {
        await this.galleryService.updateGalleryItem(this.editId, data as any);
      } else {
        await this.galleryService.addGalleryItem(data as any);
      }

      // Sin esto el formulario sigue «sucio» y el guardia avisaría de
      // cambios sin guardar justo DESPUÉS de haber guardado bien.
      this.form.markAsPristine();
      this.router.navigate(['/haupstadt/carousel']);
    } catch (err: any) {
      console.error('Error al guardar:', err?.code, err?.message, err);
      alert('Error al guardar. Inténtalo de nuevo.');
    } finally {
      this.isSaving = false;
    }
  }
}
