import { Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title, Meta } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { LegalService } from '../../services/legal.service';
import { DocumentoLegal } from '../../interfaces/legal';
import { renderizarMarkdown } from '../../shared/markdown';
import { ToastService } from '../../services/toast.service';

/**
 * La página de cualquier documento legal.
 *
 * Es UNA sola para los cinco —condiciones, privacidad, cookies, aviso legal y
 * devoluciones— y decide cuál mostrar por lo que diga la URL: `/legal/returns`,
 * `/legal/privacy`… Se hizo así en vez de un componente por documento por dos
 * motivos:
 *
 *  1. La coherencia visual la garantiza el código y no la disciplina de quien
 *     escriba el siguiente.
 *  2. El día que haga falta un sexto documento, Nando lo crea desde Haupstadt
 *     sin que nadie toque código.
 */
@Component({
  selector: 'app-legal',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './legal.component.html',
  styleUrls: ['./legal.component.css'],
})
export class LegalComponent implements OnInit {
  private route        = inject(ActivatedRoute);
  private legalService = inject(LegalService);
  private titleService = inject(Title);
  private metaService  = inject(Meta);
  private destroyRef   = inject(DestroyRef);
  private toastService = inject(ToastService);

  documento = signal<DocumentoLegal | null>(null);
  cargando  = signal(true);

  /** El Markdown ya convertido. Se recalcula solo si cambia el documento. */
  cuerpoHtml = computed(() => {
    const d = this.documento();
    return d ? renderizarMarkdown(d.cuerpo) : '';
  });

  /** La fecha de la última edición, en un formato que lea un humano. */
  actualizado = computed(() => {
    const iso = this.documento()?.actualizado;
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
  });

  ngOnInit(): void {
    // `paramMap` y no `snapshot`: desde el pie se puede saltar de una política a
    // otra sin salir del componente, y con una foto del arranque el contenido no
    // cambiaría al pulsar el segundo enlace.
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = params.get('slug') ?? '';
        this.cargando.set(true);
        this.documento.set(null);
        if (!id) {
          this.cargando.set(false);
          return;
        }
        this.cargar(id);
      });
  }

  /**
   * Copia un correo al pulsarlo.
   *
   * El contenido del documento se pinta con `[innerHTML]`, y ahi Angular no
   * engancha eventos: por eso se escucha el clic en el contenedor y se mira si
   * lo pulsado lleva la clase `copiar`. El correo se lee del texto del propio
   * elemento, sin atributos `data-`, porque el saneador de Angular no garantiza
   * que los conserve.
   */
  copiarSiEsCorreo(evento: Event): void {
    const destino = evento.target as HTMLElement | null;
    if (!destino || !destino.classList.contains('copiar')) return;

    const correo = (destino.textContent ?? '').trim();
    if (!correo) return;

    this.copiar(correo).then((copiado) => {
      if (copiado) {
        this.toastService.showInfo('Email copied');
        return;
      }
      // No se pudo copiar: al menos se deja seleccionado para que baste con
      // el gesto de copiar del propio dispositivo.
      const rango = document.createRange();
      rango.selectNodeContents(destino);
      const seleccion = window.getSelection();
      seleccion?.removeAllRanges();
      seleccion?.addRange(rango);
      this.toastService.showInfo('Selected — copy it with your device');
    });
  }

  /**
   * Dos intentos, porque el bueno no siempre esta disponible.
   *
   * `navigator.clipboard` solo existe en conexiones seguras: https o localhost.
   * Probando desde un movil contra `http://192.168.x.x` NO esta, y sin el
   * respaldo el boton no haria nada sin explicar por que.
   */
  private async copiar(texto: string): Promise<boolean> {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(texto);
        return true;
      }
    } catch {
      // Cae al metodo antiguo.
    }

    try {
      const campo = document.createElement('textarea');
      campo.value = texto;
      campo.setAttribute('readonly', '');
      campo.style.position = 'fixed';
      campo.style.opacity = '0';
      document.body.appendChild(campo);
      campo.select();
      const copiado = document.execCommand('copy');
      document.body.removeChild(campo);
      return copiado;
    } catch {
      return false;
    }
  }

  private cargar(id: string): void {
    this.legalService
      .obtener(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (doc) => {
          this.documento.set(doc);
          this.cargando.set(false);
          if (doc) {
            this.titleService.setTitle(`${doc.titulo} — Nando Vivas`);
            // Estas páginas no aportan nada en una búsqueda y pueden competir
            // con las que sí: se publican, pero no se indexan.
            this.metaService.updateTag({ name: 'robots', content: 'noindex' });
          }
        },
        error: () => {
          this.documento.set(null);
          this.cargando.set(false);
        },
      });
  }
}
