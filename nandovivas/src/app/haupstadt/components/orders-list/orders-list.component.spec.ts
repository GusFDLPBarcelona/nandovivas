import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAX_NOTAS, OrdersListComponent } from './orders-list.component';
import { EtiquetaService } from '../../services/etiqueta.service';
import { OrdersAdminService } from '../../services/orders-admin.service';
import { NotaPedido, PedidoPanel } from '../../../interfaces/order';

// Monta la pantalla de pedidos de verdad, con un servicio falso: ni servidor ni
// sesión iniciada.
describe('OrdersListComponent', () => {
  let fixture: ComponentFixture<OrdersListComponent>;
  let listar: jasmine.Spy;
  let guardar: jasmine.Spy;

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
    // Por defecto ya visto: así abrir un pedido no dispara llamadas en los demás tests.
    visto: true,
    avisoEnviado: null,
    correccionEnviada: null,
    etiquetaImpresa: null,
    notas: [],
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
    guardar = jasmine.createSpy('guardar');
    TestBed.configureTestingModule({
      imports: [OrdersListComponent],
      providers: [{ provide: OrdersAdminService, useValue: { listar, guardar } }, EtiquetaService],
    });
  });

  it('pone arriba lo que falta por enviar, empezando por quien más espera', async () => {
    // El servidor los manda del más reciente al más antiguo.
    listar.and.resolveTo([pedido('NV-4'), pedido('NV-3', { estado: 'enviado' }), pedido('NV-2')]);
    await montar();

    expect(textos('.numero')).toEqual(['NV-2', 'NV-4', 'NV-3']);
  });

  it('marca los pedidos sin ver y deja de marcarlos al abrirlos', async () => {
    listar.and.resolveTo([pedido('NV-1', { visto: false }), pedido('NV-2')]);
    guardar.and.callFake(async (c: any) => pedido(c.id, { visto: true }));
    await montar();

    const marcados = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.pedido') as NodeListOf<HTMLElement>)
        .filter(e => e.classList.contains('sin-ver')).length;
    expect(marcados()).toBe(1);

    const filas = Array.from(fixture.nativeElement.querySelectorAll('.resumen') as NodeListOf<HTMLElement>);
    filas.find(f => f.textContent!.includes('NV-1'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', visto: true });
    expect(marcados()).toBe(0);
  });

  it('abrir uno ya visto no llama al servidor', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    await montar();
    fixture.nativeElement.querySelector('.resumen').click();
    await fixture.whenStable();
    expect(guardar).not.toHaveBeenCalled();
  });

  it('al abrir un pedido enseña la dirección como va en el paquete', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    await montar();
    expect(textos('address')).toEqual([]);

    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();

    expect(textos('address span')).toEqual(['Laura Ejemplo', 'Carrer de Mostra 45', '46001 València', 'España']);
  });

  it('imprimir la etiqueta pasa el pedido de nuevo a en preparación, una sola vez', async () => {
    spyOn(TestBed.inject(EtiquetaService), 'imprimir').and.resolveTo(true);
    listar.and.resolveTo([pedido('NV-1')]);
    guardar.and.resolveTo(pedido('NV-1', { etiquetaImpresa: '2026-12-02T10:00:00.000Z' }));
    await montar();
    expect(textos('.estado')).toEqual(['Nuevo']);
    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();

    await pulsar('Imprimir etiqueta');
    expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', etiqueta: true });
    expect(textos('.estado')).toEqual(['En preparación']);

    await pulsar('Imprimir etiqueta');
    expect(guardar).toHaveBeenCalledTimes(1);
  });

  it('imprime la etiqueta del pedido y la quita al terminar', async () => {
    const imprimir = spyOn(window, 'print');
    listar.and.resolveTo([pedido('NV-1')]);
    await montar();

    await TestBed.inject(EtiquetaService).imprimir(pedido('NV-7'));

    expect(imprimir).toHaveBeenCalledTimes(1);
    const etiqueta = document.querySelector('body > app-etiqueta-envio')!;
    expect(etiqueta.textContent).toContain('NV-7');
    expect(etiqueta.textContent).toContain('Carrer de Mostra 45');
    expect(etiqueta.textContent).toContain('46001 València');

    window.dispatchEvent(new Event('afterprint'));
    expect(document.querySelector('app-etiqueta-envio')).toBeNull();
  });

  const pulsar = async (texto: string) => {
    const boton = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find(b => b.textContent!.trim() === texto)!;
    boton.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const escribirSeguimiento = (valor: string) => {
    const campo: HTMLInputElement = fixture.nativeElement.querySelector('.seguimiento input');
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('no avisa al cliente hasta que se confirma', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    guardar.and.resolveTo(pedido('NV-1', { estado: 'enviado', seguimiento: 'PQ1' }));
    await montar();
    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();
    escribirSeguimiento('PQ1');

    await pulsar('Marcar como enviado');
    expect(guardar).not.toHaveBeenCalled();

    await pulsar('Enviar');
    expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', seguimiento: 'PQ1', enviar: true });
    expect(textos('.section-title')).toEqual(['Por enviar (0)', 'Enviados (1)']);
    expect(fixture.componentInstance.hayCambios()).toBeFalse();
  });

  it('avisa en una alerta de que se manda un email, y de si falta el seguimiento', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    await montar();

    await pulsar('Marcar como enviado');
    const alerta: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    expect(alerta.open).toBeTrue();
    expect(alerta.textContent).toContain('Falta el número de seguimiento');
    expect(alerta.textContent).toContain('Se enviará un email al cliente');
    expect(document.activeElement?.textContent?.trim()).toBe('Cancelar');

    await pulsar('Cancelar');
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
    expect(guardar).not.toHaveBeenCalled();

    escribirSeguimiento('PQ1');
    await pulsar('Marcar como enviado');
    expect(textos('dialog')[0]).not.toContain('Falta el número');
    expect(textos('dialog')[0]).toContain('Se enviará un email al cliente');
  });

  describe('deshacer un envío', () => {
    const enviado = () => pedido('NV-1', { estado: 'enviado', enviado: '2026-12-02T10:00:00.000Z', seguimiento: 'PQ1', etiquetaImpresa: '2026-12-01T12:00:00.000Z' });
    const abrirAlerta = async () => {
      listar.and.resolveTo([enviado()]);
      await montar();
      fixture.nativeElement.querySelector('.resumen').click();
      fixture.detectChanges();
      await pulsar('Deshacer envío');
    };

    it('no ofrece deshacer en un pedido que no está enviado', async () => {
      listar.and.resolveTo([pedido('NV-1')]);
      await montar();
      fixture.nativeElement.querySelector('.resumen').click();
      fixture.detectChanges();
      expect(textos('button')).not.toContain('Deshacer envío');
    });

    it('pregunta antes y se entra por «Cancelar», que no cambia nada', async () => {
      await abrirAlerta();
      const alerta: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
      expect(alerta.open).toBeTrue();
      expect(alerta.textContent).toContain('¿Le escribimos para corregirlo?');
      expect(document.activeElement?.textContent?.trim()).toBe('Cancelar');
      expect(guardar).not.toHaveBeenCalled();

      await pulsar('Cancelar');
      expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
      expect(guardar).not.toHaveBeenCalled();
    });

    it('«Deshacer sin avisar» no pide el correo', async () => {
      await abrirAlerta();
      guardar.and.resolveTo(pedido('NV-1', { seguimiento: 'PQ1', etiquetaImpresa: '2026-12-01T12:00:00.000Z' }));
      await pulsar('Deshacer sin avisar');
      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', deshacer: true });
      expect(textos('.section-title')).toEqual(['Por enviar (1)']);
      expect(textos('.estado')).toEqual(['En preparación']);
    });

    it('«Deshacer y avisar al cliente» sí lo pide', async () => {
      await abrirAlerta();
      guardar.and.resolveTo(pedido('NV-1', { correccionEnviada: true }));
      await pulsar('Deshacer y avisar al cliente');
      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', deshacer: true, avisar: true });
    });

    it('si el aviso de corrección no salió, lo dice', async () => {
      await abrirAlerta();
      guardar.and.resolveTo(pedido('NV-1', { correccionEnviada: false }));
      await pulsar('Deshacer y avisar al cliente');
      // El pedido sigue desplegado: el aviso aparece en su detalle.
      expect(textos('.aviso-error')[0]).toContain('el aviso de corrección no salió');
    });

    it('si el servidor falla, el pedido sigue enviado y se explica por qué', async () => {
      await abrirAlerta();
      guardar.and.rejectWith(new Error('Ese pedido no estaba marcado como enviado.'));
      await pulsar('Deshacer sin avisar');
      expect(textos('.section-title')).toEqual(['Por enviar (0)', 'Enviados (1)']);
      expect(textos('.aviso-error')[0]).toContain('no estaba marcado como enviado');
    });
  });

  describe('notas', () => {
    const nota = (id: string, extra: Partial<NotaPedido> = {}): NotaPedido =>
      ({ id, texto: `texto ${id}`, fecha: '2026-12-10T09:30:00.000Z', autor: 'nando@example.com', importante: false, ...extra });
    const abrir = async (notas: NotaPedido[]) => {
      listar.and.resolveTo([pedido('NV-1', { notas })]);
      await montar();
      fixture.nativeElement.querySelector('.resumen').click();
      fixture.detectChanges();
    };
    const escribirNota = (valor: string) => {
      const campo: HTMLInputElement = fixture.nativeElement.querySelector('.nota-nueva input');
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const boton = (selector: string, i = 0) => fixture.nativeElement.querySelectorAll(selector)[i] as HTMLButtonElement;
    const esperar = async () => { await fixture.whenStable(); fixture.detectChanges(); };
    const campo = () => fixture.nativeElement.querySelector('.nota-nueva input') as HTMLInputElement;

    it('por defecto enseña solo una nota, y «+ N más» las despliega todas', async () => {
      await abrir([nota('n1'), nota('n2'), nota('n3', { fecha: null, autor: '' })]);
      expect(textos('.nota-texto')).toEqual(['texto n3']);
      expect(textos('.nota-meta')).toEqual(['sin fecha']);
      expect(textos('.notas .enlace')).toContain('+ 2 más');

      await pulsar('+ 2 más');
      expect(textos('.nota-texto')).toEqual(['texto n1', 'texto n2', 'texto n3']);
      expect(textos('.nota-meta')[0]).toMatch(/^10\/12\/26 \d\d:\d\d · nando$/);

      await pulsar('Ver menos');
      expect(textos('.nota-texto')).toEqual(['texto n3']);
    });

    it('el pedido plegado lleva una estrella si alguna de sus notas es importante', async () => {
      listar.and.resolveTo([
        pedido('NV-1', { notas: [nota('a', { importante: true }), nota('b')] }),
        pedido('NV-2', { notas: [nota('c')] }),
        pedido('NV-3'),
      ]);
      await montar();
      const filas = Array.from(fixture.nativeElement.querySelectorAll('.resumen') as NodeListOf<HTMLElement>);
      const conMarca = filas.filter(f => f.querySelector('.marca-importante')).map(f => f.querySelector('.numero')!.textContent!.trim());
      expect(conMarca).toEqual(['NV-1']);
      // Sin abrir ningún pedido: la marca se ve con todo plegado.
      expect(fixture.nativeElement.querySelector('.detalle')).toBeNull();
    });

    it('la nota de referencia es la última con estrella, y si no hay, la última', async () => {
      await abrir([nota('n1', { importante: true }), nota('n2', { importante: true }), nota('n3')]);
      expect(textos('.nota-texto')).toEqual(['texto n2']);
    });

    it('con una sola nota no ofrece «+ N más», y sin notas no enseña ninguna', async () => {
      await abrir([nota('n1')]);
      expect(textos('.notas .enlace').join(' ')).not.toContain('más');
      await abrir([]);
      expect(fixture.nativeElement.querySelector('.nota-fila')).toBeNull();
    });

    it('«Añadir nota» abre el campo; se añade con el botón y el campo vuelve a cerrarse', async () => {
      await abrir([]);
      expect(campo()).toBeNull();
      await pulsar('Añadir nota');
      expect(campo()).not.toBeNull();
      expect(boton('.nota-nueva button').disabled).toBeTrue();

      guardar.and.resolveTo(pedido('NV-1', { notas: [nota('n1', { texto: 'llamar antes' })] }));
      escribirNota('  llamar antes ');
      expect(fixture.componentInstance.hayCambios()).toBeTrue();
      await pulsar('Añadir');

      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', notaNueva: 'llamar antes' });
      expect(textos('.nota-texto')).toEqual(['llamar antes']);
      expect(campo()).toBeNull();
      expect(fixture.componentInstance.hayCambios()).toBeFalse();
    });

    it('un texto escrito y sin añadir no se esconde ni se pierde', async () => {
      await abrir([]);
      await pulsar('Añadir nota');
      escribirNota('a medias');
      fixture.componentInstance.campoNotaId.set(null);
      fixture.detectChanges();
      expect(campo().value).toBe('a medias');
    });

    it('guardar una nota no toca el seguimiento que está a medias', async () => {
      await abrir([]);
      escribirSeguimiento('PQ1');
      await pulsar('Añadir nota');
      guardar.and.resolveTo(pedido('NV-1', { notas: [nota('n1')] }));
      escribirNota('algo');
      await pulsar('Añadir');

      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', notaNueva: 'algo' });
      expect((fixture.nativeElement.querySelector('.seguimiento input') as HTMLInputElement).value).toBe('PQ1');
      expect(fixture.componentInstance.hayCambios()).toBeTrue();
    });

    it('con el máximo de notas no ofrece añadir otra', async () => {
      await abrir(Array.from({ length: MAX_NOTAS }, (_, i) => nota(`n${i}`)));
      expect(textos('.notas .enlace')).not.toContain('Añadir nota');
      expect(campo()).toBeNull();
      expect(textos('.notas-aviso').join(' ')).toContain(`Máximo ${MAX_NOTAS} notas`);
    });

    it('la estrella se pone y se quita, y se ve', async () => {
      await abrir([nota('n1')]);
      guardar.and.resolveTo(pedido('NV-1', { notas: [nota('n1', { importante: true })] }));
      boton('.nota-estrella').click();
      await esperar();
      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', notaEstrella: { id: 'n1', importante: true } });
      expect(fixture.nativeElement.querySelector('.nota-fila').classList).toContain('importante');

      guardar.and.resolveTo(pedido('NV-1', { notas: [nota('n1')] }));
      boton('.nota-estrella').click();
      await esperar();
      expect(guardar).toHaveBeenCalledWith({ id: 'NV-1', notaEstrella: { id: 'n1', importante: false } });
    });

    it('la cruz pide dos pulsaciones: la primera pregunta, la segunda borra', async () => {
      await abrir([nota('n1', { importante: true }), nota('n2')]);
      guardar.and.resolveTo(pedido('NV-1', { notas: [nota('n2')] }));

      boton('.nota-borrar').click();
      await esperar();
      expect(guardar).not.toHaveBeenCalled();
      expect(boton('.nota-borrar').textContent!.trim()).toBe('¿Borrar?');

      boton('.nota-borrar').click();
      await esperar();
      expect(guardar).toHaveBeenCalledOnceWith({ id: 'NV-1', notaBorrar: 'n1' });
      expect(textos('.nota-texto')).toEqual(['texto n2']);
    });

    it('si el servidor rechaza la nota, lo dice y no pierde lo escrito', async () => {
      await abrir([]);
      await pulsar('Añadir nota');
      guardar.and.rejectWith(new Error('Un pedido admite como mucho 5 notas.'));
      escribirNota('algo importante');
      await pulsar('Añadir');
      expect(textos('.aviso-error')).toEqual(['Un pedido admite como mucho 5 notas.']);
      expect(campo().value).toBe('algo importante');
    });

    it('pulsar una nota larga la despliega y otra pulsación la recoge', async () => {
      await abrir([nota('n1')]);
      boton('.nota-texto').click();
      fixture.detectChanges();
      expect(boton('.nota-texto').classList).toContain('desplegada');
      boton('.nota-texto').click();
      fixture.detectChanges();
      expect(boton('.nota-texto').classList).not.toContain('desplegada');
    });
  });

  it('si falla al guardar, lo dice y no pierde lo escrito', async () => {
    listar.and.resolveTo([pedido('NV-1')]);
    guardar.and.rejectWith(new Error('Sin conexión.'));
    await montar();
    fixture.nativeElement.querySelector('.resumen').click();
    fixture.detectChanges();
    escribirSeguimiento('PQ1');

    await pulsar('Guardar');

    expect(textos('.aviso-error')).toEqual(['Sin conexión.']);
    expect(fixture.nativeElement.querySelector('.seguimiento input').value).toBe('PQ1');
    expect(fixture.componentInstance.hayCambios()).toBeTrue();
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
