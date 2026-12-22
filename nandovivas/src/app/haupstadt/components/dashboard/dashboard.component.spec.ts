import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DashboardComponent } from './dashboard.component';
import { OrdersAdminService } from '../../services/orders-admin.service';
import { ProjectsService } from '../../../services/projects.service';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { ProductsService } from '../../../services/products.service';
import { ShippingService } from '../../../services/shipping.service';

// La tarjeta de pedidos de Inicio, con servicios falsos.
describe('DashboardComponent', () => {
  let listar: jasmine.Spy;

  const tarjeta = async (): Promise<string> => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.stat-card').textContent.replace(/\s+/g, ' ').trim();
  };

  beforeEach(() => {
    listar = jasmine.createSpy('listar');
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: OrdersAdminService, useValue: { listar } },
        { provide: ProjectsService, useValue: { getProjects: () => of([]) } },
        { provide: WellcomeGalleryService, useValue: { getGalleryItems: () => of([]) } },
        { provide: ProductsService, useValue: { getProducts: () => of([]) } },
        { provide: ShippingService, useValue: { getSettings: () => of(null) } },
      ],
    });
  });

  it('cuenta los pedidos en sus tres estados', async () => {
    listar.and.resolveTo([
      { estado: 'pagado', etiquetaImpresa: null },
      { estado: 'pagado', etiquetaImpresa: null },
      { estado: 'pagado', etiquetaImpresa: '2026-12-02' },
      // Enviado sin haber impreso la etiqueta desde el panel: cuenta como enviado.
      { estado: 'enviado', etiquetaImpresa: null },
    ]);

    expect(await tarjeta()).toContain('Pedidos nuevos2 1 en preparación · 1 enviado');
  });

  describe('notas importantes', () => {
    const conNota = (numero: string, notas: any[]) => ({ numero, estado: 'enviado', etiquetaImpresa: null, notas });
    const nota = (id: string, texto: string, fecha: string | null, importante = true) =>
      ({ id, texto, fecha, autor: 'nando@example.com', importante });
    const segunda = async (): Promise<string> => {
      const fixture = TestBed.createComponent(DashboardComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement.querySelectorAll('.stat-card')[1].textContent.replace(/\s+/g, ' ').trim();
    };

    it('cuenta solo las que tienen estrella, también las de pedidos enviados', async () => {
      listar.and.resolveTo([
        conNota('NV-1', [nota('a', 'llamar antes', '2026-12-10T09:00:00.000Z'), nota('b', 'sin estrella', '2026-12-11T09:00:00.000Z', false)]),
      ]);
      const texto = await segunda();
      expect(texto).toContain('Notas importantes');
      expect(texto).toContain('1');
      expect(texto).toContain('NV-1 · 10/12 · llamar antes');
      expect(texto).not.toContain('sin estrella');
    });

    it('enseña solo la más reciente y dice cuántas más hay', async () => {
      listar.and.resolveTo([
        conNota('NV-1', [nota('a', 'vieja', '2026-12-01T09:00:00.000Z'), nota('b', 'media', '2026-12-05T09:00:00.000Z')]),
        conNota('NV-2', [nota('c', 'nueva', '2026-12-20T09:00:00.000Z'), nota('d', 'heredada', null)]),
      ]);
      const texto = await segunda();
      expect(texto).toContain('NV-2 · 20/12 · nueva');
      for (const otra of ['vieja', 'media', 'heredada']) expect(texto).not.toContain(otra);
      expect(texto).toContain('+ 3 más');
    });

    it('con una sola no sale «+ N más»', async () => {
      listar.and.resolveTo([conNota('NV-1', [nota('a', 'única', '2026-12-01T09:00:00.000Z')])]);
      expect(await segunda()).not.toContain('más');
    });

    it('sin ninguna con estrella lo dice, y un servidor sin notas no rompe Inicio', async () => {
      listar.and.resolveTo([conNota('NV-1', [nota('a', 'x', null, false)])]);
      expect(await segunda()).toContain('Ninguna marcada con estrella');

      listar.and.resolveTo([{ estado: 'pagado', etiquetaImpresa: null }]);
      expect(await segunda()).toContain('Ninguna marcada con estrella');
    });
  });

  it('si no cargan, lo dice en vez de poner un cero', async () => {
    listar.and.rejectWith(new Error('Sin conexión.'));

    const texto = await tarjeta();
    expect(texto).toContain('No se han podido cargar');
    expect(texto).not.toContain('0');
  });
});
