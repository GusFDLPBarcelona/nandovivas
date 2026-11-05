import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LegalAdminService } from '../../services/legal-admin.service';
import { DocumentoLegal, VersionLegal } from '../../../interfaces/legal';
import { renderizarMarkdown } from '../../../shared/markdown';
import { PantallaConCambios } from '../../guards/cambios-sin-guardar.guard';

/**
 * Los textos legales.
 *
 * Dos vistas en un componente, como en las tarifas de envío: la lista de los
 * documentos y un editor que muestra uno cada vez.
 *
 * La vista previa no es un adorno. Nando escribe en Markdown, y un `##` mal
 * puesto no da ningún error: simplemente sale un título que no es un título, o
 * una lista que se lee como un párrafo. Sin ver el resultado, el fallo llega a
 * la web publicada. La vista previa usa el MISMO conversor que la tienda, así
 * que lo que se ve aquí es exactamente lo que verá un cliente.
 */
@Component({
  selector: 'app-legal-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './legal-admin.component.html',
  styleUrls: ['./legal-admin.component.css', '../../../shared/texto-legal.css'],
})
export class LegalAdminComponent implements OnInit, PantallaConCambios {
  private legalAdmin = inject(LegalAdminService);
  private destroyRef = inject(DestroyRef);

  documentos = signal<DocumentoLegal[]>([]);
  cargando   = signal(true);
  guardando  = signal(false);
  mensaje    = signal('');
  error      = signal('');

  /** El documento abierto en el editor. Es una copia: así cancelar es gratis. */
  editando = signal<DocumentoLegal | null>(null);

  /** Cómo estaba el documento al abrirlo, para saber si se ha tocado algo. */
  private guardado = signal<string>('');

  /** Mismo patrón que las tarifas de envío: el botón de guardar solo se
   *  enciende si de verdad hay algo distinto que guardar. */
  hayCambios = computed(() =>
    // Sin documento abierto no hay nada que perder. Sin esta primera
    // condición `JSON.stringify(null)` daría `"null"`, que no es igual a la
    // cadena vacía de `guardado`, y el guardia preguntaría al salir de Legal
    // aunque no se hubiera abierto ningún texto.
    this.editando() !== null && JSON.stringify(this.editando()) !== this.guardado(),
  );

  /** La llama el guardia de la ruta al elegir salir perdiendo lo escrito. */
  descartarCambios(): void {
    this.cancelar();
  }

  /** Cerrar la pestaña o recargar no pasa por el router; solo lo frena esto. */
  @HostListener('window:beforeunload', ['$event'])
  avisarAlCerrar(evento: BeforeUnloadEvent): void {
    if (!this.hayCambios()) return;
    evento.preventDefault();
    evento.returnValue = '';
  }

  vistaPrevia = signal(false);
  /** Se ha pedido salir del editor teniendo cambios sin guardar. */
  confirmandoSalir = signal(false);
  historial   = signal<VersionLegal[] | null>(null);
  cargandoHistorial = signal(false);

  /** El texto del editor, pasado por el mismo conversor que usa la tienda. */
  previaHtml = computed(() => {
    const d = this.editando();
    return d ? renderizarMarkdown(d.cuerpo) : '';
  });

  ngOnInit(): void {
    this.legalAdmin
      .listar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (docs) => {
          this.documentos.set(docs);
          this.cargando.set(false);
        },
        error: () => {
          this.error.set('No se han podido cargar los documentos.');
          this.cargando.set(false);
        },
      });
  }

  editar(documento: DocumentoLegal): void {
    // Copia y no referencia: si se edita el objeto de la lista, cancelar no
    // devolvería nada a su sitio porque ya estaría cambiado.
    this.editando.set({ ...documento });
    this.guardado.set(JSON.stringify(documento));
    this.confirmandoSalir.set(false);
    this.vistaPrevia.set(false);
    this.historial.set(null);
    this.mensaje.set('');
    this.error.set('');
  }

  /**
   * Salir del editor, por la miga de pan o por el botón de cancelar.
   *
   * Si hay cambios sin guardar no se sale a la primera: el texto que hay en
   * pantalla es, en ese momento, el único sitio donde existe lo escrito.
   */
  intentarSalir(): void {
    if (this.hayCambios()) {
      this.confirmandoSalir.set(true);
      return;
    }
    this.cancelar();
  }

  seguirEditando(): void {
    this.confirmandoSalir.set(false);
  }

  cancelar(): void {
    this.editando.set(null);
    this.guardado.set('');
    this.historial.set(null);
    this.confirmandoSalir.set(false);
  }

  /**
   * Se llama desde cada campo del formulario.
   *
   * Hace falta porque `[(ngModel)]` modifica las propiedades del objeto SIN
   * reemplazarlo, y una señal solo avisa cuando cambia la referencia. Sin esto,
   * `hayCambios` no se enteraría de nada y el botón no se encendería nunca.
   */
  tocado(): void {
    this.mensaje.set('');
    this.editando.update((d) => (d ? { ...d } : null));
  }

  async guardar(): Promise<void> {
    const documento = this.editando();
    if (!documento) return;

    if (!documento.titulo.trim()) {
      this.error.set('El título no puede quedar vacío: es lo que se ve arriba de la página.');
      return;
    }

    this.guardando.set(true);
    this.error.set('');

    try {
      await this.legalAdmin.guardar(documento);
      this.mensaje.set('Guardado. La web ya muestra esta versión.');
      this.editando.set(null);
      this.guardado.set('');
      this.historial.set(null);
    } catch {
      // Sin tragarse el fallo en silencio: si no se ha guardado, el texto que
      // hay en pantalla es el único sitio donde existe lo escrito.
      this.error.set('No se ha podido guardar. No cierres esta pantalla: el texto sigue aquí.');
    } finally {
      this.guardando.set(false);
    }
  }

  /**
   * Abre o cierra el historial, con el mismo botón.
   *
   * Un control que abre y otro distinto que cierra obliga a buscar el segundo
   * donde no está. El que abrió es el que la gente vuelve a mirar.
   */
  async verHistorial(): Promise<void> {
    if (this.historial() !== null) {
      this.historial.set(null);
      return;
    }

    const documento = this.editando();
    if (!documento) return;

    this.cargandoHistorial.set(true);
    try {
      this.historial.set(await this.legalAdmin.versiones(documento.id));
    } catch {
      this.error.set('No se ha podido leer el historial.');
    } finally {
      this.cargandoHistorial.set(false);
    }
  }

  cerrarHistorial(): void {
    this.historial.set(null);
  }

  /** Una fecha que lea un humano, o un guion si el documento nunca se guardó. */
  fecha(iso: string | null): string {
    if (!iso) return '—';
    // Mes abreviado a proposito: con el nombre entero la fecha no cabe en una
    // linea de la tabla y cada fila crece al doble de alto.
    return new Date(iso).toLocaleString('es-ES', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }
}
