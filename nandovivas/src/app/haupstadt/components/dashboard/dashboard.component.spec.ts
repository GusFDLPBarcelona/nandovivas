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

    expect(await tarjeta()).toContain('Pedidos nuevos◰2 1 en preparación · 1 enviado');
  });

  it('si no cargan, lo dice en vez de poner un cero', async () => {
    listar.and.rejectWith(new Error('Sin conexión.'));

    const texto = await tarjeta();
    expect(texto).toContain('No se han podido cargar');
    expect(texto).not.toContain('0');
  });
});
