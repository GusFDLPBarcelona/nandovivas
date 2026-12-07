import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { cambiosSinGuardarGuard, PantallaConCambios } from './cambios-sin-guardar.guard';
import { ConfirmarSalidaService } from '../services/confirmar-salida.service';

describe('cambiosSinGuardarGuard', () => {
  let aviso: ConfirmarSalidaService;

  // Una pantalla de mentira: solo lo que el guardia le pide.
  function pantalla(conCambios: boolean) {
    return {
      hayCambios: () => conCambios,
      descartarCambios: jasmine.createSpy('descartarCambios'),
    } satisfies PantallaConCambios;
  }

  // Los guardias funcionales usan inject(): hay que llamarlos dentro del
  // contexto de inyección de Angular, como hace el router.
  function salirDe(p: PantallaConCambios): Promise<boolean> {
    return TestBed.runInInjectionContext(() =>
      cambiosSinGuardarGuard(p, {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot),
    ) as Promise<boolean>;
  }

  beforeEach(() => {
    aviso = TestBed.inject(ConfirmarSalidaService);
  });

  it('sin cambios, deja salir sin preguntar', async () => {
    expect(await salirDe(pantalla(false))).toBeTrue();
    expect(aviso.preguntando()).toBeFalse();
  });

  it('con cambios, para la navegación y enseña el aviso', () => {
    salirDe(pantalla(true));

    expect(aviso.preguntando()).toBeTrue();
  });

  it('«seguir editando» se queda en la pantalla y no toca lo escrito', async () => {
    const p = pantalla(true);
    const respuesta = salirDe(p);

    aviso.contestar(false);

    expect(await respuesta).toBeFalse();
    expect(p.descartarCambios).not.toHaveBeenCalled();
    expect(aviso.preguntando()).toBeFalse();
  });

  it('«salir» deja ir y descarta lo escrito', async () => {
    const p = pantalla(true);
    const respuesta = salirDe(p);

    aviso.contestar(true);

    expect(await respuesta).toBeTrue();
    expect(p.descartarCambios).toHaveBeenCalled();
  });
});

describe('ConfirmarSalidaService', () => {
  it('si llega otra pregunta antes de contestar, la primera se cancela', async () => {
    // Pasa con la flecha de atrás del navegador, que el fondo del aviso no
    // tapa. Sin cancelarla, la primera navegación se quedaría colgada.
    const aviso = TestBed.inject(ConfirmarSalidaService);
    const primera = aviso.preguntar();
    const segunda = aviso.preguntar();

    expect(await primera).toBeFalse();

    aviso.contestar(true);
    expect(await segunda).toBeTrue();
  });
});
