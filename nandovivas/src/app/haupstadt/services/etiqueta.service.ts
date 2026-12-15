import { ComponentRef, EnvironmentInjector, Injectable, createComponent, inject } from '@angular/core';
import { PedidoPanel } from '../../interfaces/order';
import { EtiquetaEnvioComponent } from '../components/etiqueta-envio/etiqueta-envio.component';

/** Imprime la etiqueta de un pedido. La cuelga directamente de `body` para que
 *  al imprimir baste con esconder a sus hermanos, y la quita al terminar. */
@Injectable()
export class EtiquetaService {
  private injector = inject(EnvironmentInjector);
  private actual: ComponentRef<EtiquetaEnvioComponent> | null = null;

  /** Dice si llegó a abrirse la impresión. Que luego se cancele no se puede
   *  saber: el navegador no lo cuenta. */
  async imprimir(pedido: PedidoPanel): Promise<boolean> {
    this.quitar();

    const hueco = document.body.appendChild(document.createElement('app-etiqueta-envio'));
    const ref = createComponent(EtiquetaEnvioComponent, {
      environmentInjector: this.injector,
      hostElement: hueco,
    });
    this.actual = ref;
    ref.setInput('pedido', pedido);
    ref.changeDetectorRef.detectChanges();

    // Sin esperar, la primera etiqueta puede salir sin logo. Si el logo falla,
    // se imprime igual: lo que importa es la dirección.
    await hueco.querySelector('img')?.decode().catch(() => undefined);
    await document.fonts.ready;

    // Pulsaron otro pedido mientras cargaba: manda el último.
    if (this.actual !== ref) return false;

    window.addEventListener('afterprint', () => this.quitar(ref), { once: true });
    window.print();
    return true;
  }

  private quitar(ref = this.actual) {
    if (!ref || ref !== this.actual) return;
    const hueco = ref.location.nativeElement as HTMLElement;
    ref.destroy();
    hueco.remove();
    this.actual = null;
  }
}
