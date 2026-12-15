import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OrdersListComponent } from './orders-list.component';
import { OrdersAdminService } from '../../services/orders-admin.service';
import { PedidoPanel } from '../../../interfaces/order';

// Monta la pantalla de pedidos de verdad, con un servicio falso: ni servidor ni
// sesión iniciada.
describe('OrdersListComponent', () => {
  let fixture: ComponentFixture<OrdersListComponent>;
  let listar: jasmine.Spy;

  const pedido = (numero: string, extra: Partial<PedidoPanel> = {}): PedidoPanel => ({
    id: numero,
    numero,
    estado: 'pagado',
    creado: null,
    pagado: '2026-12-01T10:00:00.000Z',
    enviado: null,
    cliente: { nombre: 'Laura Ejemplo', email: 'laura@example.com', telefono: '' },
    direccion: { linea1: 'Carrer de Mostra 45', linea2: '', ciudad: 'València', codigoPostal: '46001', pais: 'ES' },
    lineas: [{ nombre: 'Gorro', size: 'M', color: 'Negro', cantidad: 1, precioUnitarioCentimos: 3500, centimos: 3500 }],
    envio: { servicioNombre: 'Correos', plazo: '', centimos: 1499, gratis: false },
    totales: { subtotalCentimos: 3500, envioCentimos: 1499, totalCentimos: 4999 },
    seguimiento: null,
    emailEnviado: true,
    pagoId: 'pi_123',
    ...extra,
  });

  const montar = async () => {
    fixture = TestBed.createComponent(OrdersListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const textos = (selector: string) =>
    Array.from(fixture.nativeElement.querySelectorAll(selector) as NodeListOf<HTMLElement>).map(e => e.textContent!.trim());

  beforeEach(() => {
    listar = jasmine.createSpy('listar');
    TestBed.configureTestingModule({
      imports: [OrdersListComponent],
      providers: [{ provide: OrdersAdminService, useValue: { listar } }],
    });
  });

  it('pone arriba lo que falta por enviar, empezando por quien más espera', async () => {
    // El servidor los manda del más reciente al más antiguo.
    listar.and.resolveTo([pedido('NV-4'), pedido('NV-3', { estado: 'enviado' }), pedido('NV-2')]);
    await montar();

    expect(textos('.numero')).toEqual(['NV-2', 'NV-4', 'NV-3']);
  });

  it('al abrir un pedido enseña la dirección como va en el paquete', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    await montar();
    expect(textos('address')).toEqual([]);

    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();

    expect(textos('address span')).toEqual(['Laura Ejemplo', 'Carrer de Mostra 45', '46001 València', 'España']);
  });

  it('avisa si el correo de confirmación no salió', async () => {
    listar.and.resolveTo([pedido('NV-1', { emailEnviado: false })]);
    await montar();
    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();

    expect(textos('.aviso-error')[0]).toContain('laura@example.com');
  });

  it('si falla la carga lo dice, en vez de parecer que no hay pedidos', async () => {
    listar.and.rejectWith(new Error('No se ha podido conectar.'));
    await montar();

    expect(textos('.aviso-error')).toEqual(['No se ha podido conectar.']);
    expect(fixture.nativeElement.textContent).not.toContain('No hay nada pendiente');
  });
});
