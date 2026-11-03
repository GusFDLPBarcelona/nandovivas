import { Component, DestroyRef, OnInit, inject, input, signal, computed } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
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
  styleUrls: ['./legal.component.css', '../../shared/texto-legal.css'],
})
export class LegalComponent implements OnInit {
  private route        = inject(ActivatedRoute);
  private router       = inject(Router);
  private legalService = inject(LegalService);
  private titleService = inject(Title);
  private metaService  = inject(Meta);
  private destroyRef   = inject(DestroyRef);
  private toastService = inject(ToastService);

  /**
   * El documento a mostrar, cuando NO se usa como pagina.
   *
   * Sin esto el componente solo sabia leer la URL, y el checkout necesita
   * ensenar las condiciones SIN navegar: quien esta rellenando su direccion no
   * puede perder la pagina por ir a informarse. Pasando el `slug` a mano, el
   * mismo componente sirve dentro de una hoja de Material.
   *
   * Se reutiliza en vez de escribir un componente nuevo A PROPOSITO. Una copia
   * obligaria a repetir la plantilla, los 130px de estilos del cuerpo y la
   * logica de copiar correos, y las copias divergen: ya paso con el texto de
   * cookies, que vivia a la vez en Firestore y en la plantilla de Contact, y
   * la copia que nadie miraba acabo afirmando algo falso sobre el
   * consentimiento.
   */
  slug = input<string | undefined>(undefined);

  /**
   * Modo hoja: sin barra de vuelta y sin el hueco que esa barra reserva.
   *
   * Dentro de una hoja la barra fija de `SHOP` no solo sobra: miente. Quien
   * llega desde el checkout no quiere ir a la tienda, quiere cerrar y seguir
   * pagando.
   */
  enHoja = input(false);

  /**
   * Los cinco documentos activos, para la fila de navegacion de arriba.
   *
   * La fila existe porque antes solo se podia saltar de un documento a otro
   * volviendo a la tienda y bajando al pie. Y hace algo que el pie no hacia:
   * decir en cual estas.
   *
   * Por eso el pie ya NO se pinta en estas paginas --seria la misma lista dos
   * veces, y la de abajo peor.
   */
  documentos = toSignal(
    inject(LegalService).listar().pipe(catchError(() => of([] as DocumentoLegal[]))),
    { initialValue: [] as DocumentoLegal[] },
  );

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
    // Con un `slug` recibido no hay URL que escuchar: el documento lo decide
    // quien abre la hoja, y no cambia mientras esta abierta.
    const recibido = this.slug();
    if (recibido) {
      this.cargar(recibido);
      return;
    }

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

  /**
   * Vuelve de donde viniera el usuario, no a un sitio fijo.
   *
   * Antes el unico modo de salir era un enlace a la tienda. Quien llegaba
   * desde una ficha de producto solo queria consultar el plazo de devolucion
   * y acababa en el listado, con el producto perdido.
   *
   * El respaldo es para quien llega con la URL pegada en una pestana nueva:
   * ahi no hay historial al que volver, y la tienda es el mejor destino.
   */
  volver(): void {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    this.router.navigate(['/shop']);
  }

  private cargar(id: string): void {
    this.legalService
      .obtener(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (doc) => {
          this.documento.set(doc);
          this.cargando.set(false);
          // El titulo de la pestana y el `robots` solo se tocan cuando esto
          // es una pagina. Dentro de una hoja, cambiar el titulo renombraria
          // la pestana del checkout por debajo del usuario.
          if (doc && !this.enHoja()) {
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
