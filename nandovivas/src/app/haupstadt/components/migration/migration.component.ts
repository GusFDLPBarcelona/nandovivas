import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ProductsService } from '../../../services/products.service';
import { Product } from '../../../interfaces/product';
import { splitDescriptionAndDetails } from '../../../shared/rich-text-utils';

type Estado = 'pendiente' | 'ya-migrado' | 'sin-detalles';

interface Fila {
  id: string;
  nombre: string;
  estado: Estado;
  descripcionDespues: string;
  detallesDespues: string;
  textoIntacto: boolean;   // la comprobación de seguridad: no se pierde ni una palabra
  textoQueFaltaria: string;
}

/**
 * Herramienta de un solo uso: separa los detalles técnicos de la descripción en
 * las fichas antiguas, donde ambos compartían un único campo de texto.
 *
 * No escribe nada hasta que se pulsa el botón, y solo migra las fichas que pasan
 * la comprobación de que no se pierde texto. Una vez migradas todas, este
 * componente y su ruta se pueden borrar.
 */
@Component({
  selector: 'app-migration',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './migration.component.html',
  styleUrls: ['./migration.component.css'],
})
export class MigrationComponent implements OnInit {
  private productsService = inject(ProductsService);

  filas      = signal<Fila[]>([]);
  cargando   = signal(true);
  migrando   = signal(false);
  resultado  = signal('');

  pendientes = computed(() => this.filas().filter(f => f.estado === 'pendiente' && f.textoIntacto));
  conRiesgo  = computed(() => this.filas().filter(f => f.estado === 'pendiente' && !f.textoIntacto));

  ngOnInit(): void {
    this.productsService.getProducts().subscribe(productos => {
      this.filas.set(productos.map(p => this.analizar(p)));
      this.cargando.set(false);
    });
  }

  private analizar(p: Product): Fila {
    const { description, details } = splitDescriptionAndDetails(p.description ?? '');

    // Comprobación de seguridad: el texto resultante debe ser el original menos
    // el encabezado "Details:", que a partir de ahora lo pone la web.
    const original = this.soloTexto(p.description ?? '')
      .replace(/(product\s+)?details\s*:?/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const resultante = `${this.soloTexto(description)} ${this.soloTexto(details)}`
      .replace(/\s+/g, ' ')
      .trim();

    const estado: Estado = (p.details ?? '').trim() ? 'ya-migrado' : details ? 'pendiente' : 'sin-detalles';

    return {
      id: p.id!,
      nombre: p.name,
      estado,
      descripcionDespues: description,
      detallesDespues: details,
      textoIntacto: original === resultante,
      textoQueFaltaria: original === resultante ? '' : this.diferencia(original, resultante),
    };
  }

  private diferencia(original: string, resultante: string): string {
    return original
      .split(' ')
      .filter(palabra => !resultante.includes(palabra))
      .slice(0, 15)
      .join(' ');
  }

  private soloTexto(html: string): string {
    return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  }

  async migrar(): Promise<void> {
    const aMigrar = this.pendientes();
    if (!aMigrar.length || this.migrando()) return;

    this.migrando.set(true);
    this.resultado.set('');
    let hechas = 0;
    const fallos: string[] = [];

    for (const fila of aMigrar) {
      try {
        await this.productsService.updateProduct(fila.id, {
          description: fila.descripcionDespues,
          details:     fila.detallesDespues,
        });
        hechas++;
      } catch {
        fallos.push(fila.nombre);
      }
    }

    this.resultado.set(
      fallos.length
        ? `${hechas} fichas migradas. No se pudo con: ${fallos.join(', ')}.`
        : `${hechas} fichas migradas correctamente.`
    );
    this.migrando.set(false);
    this.filas.update(filas =>
      filas.map(f => (aMigrar.some(m => m.id === f.id) ? { ...f, estado: 'ya-migrado' as Estado } : f))
    );
  }
}
