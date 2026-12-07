import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ShippingSettingsComponent } from './shipping-settings.component';
import { ShippingService } from '../../../services/shipping.service';
import { ZonaEnvio } from '../../../interfaces/shipping';

// Test de componente: monta la pantalla de envíos de verdad, con su HTML, pero
// con un ShippingService falso. Así no hace falta Firestore ni iniciar sesión.
describe('ShippingSettingsComponent — zonas que se pisan', () => {
  let fixture: ComponentFixture<ShippingSettingsComponent>;
  let pantalla: ShippingSettingsComponent;

  const servicio = (precio: number) => [{ id: 's', nombre: 'Correos', precio, plazo: '', entregaEnPunto: false }];
  const guardadas: ZonaEnvio[] = [
    { id: 'es', nombre: 'España', paises: ['ES'], servicios: servicio(5.5) },
    { id: 'mundo', nombre: 'Resto del mundo', paises: ['*'], servicios: servicio(25) },
  ];

  const problemas = () =>
    Array.from(fixture.nativeElement.querySelectorAll('.problemas li') as NodeListOf<HTMLElement>).map(li => li.textContent!.trim());
  const botonGuardar = () => fixture.nativeElement.querySelector('.btn-guardar') as HTMLButtonElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShippingSettingsComponent],
      providers: [
        provideRouter([]),
        { provide: ShippingService, useValue: { getSettings: () => of({ zonas: structuredClone(guardadas) }) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShippingSettingsComponent);
    pantalla = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('con las zonas bien, no hay problemas', () => {
    expect(problemas()).toEqual([]);
  });

  it('marcar el comodín en una segunda zona bloquea el guardado y dice por qué', () => {
    pantalla.alternarComodin(pantalla.zonas()[0]);
    fixture.detectChanges();

    expect(problemas().some(p => p.includes('España, Resto del mundo'))).toBeTrue();
    expect(botonGuardar().disabled).toBeTrue();
  });

  it('al quitarlo, el aviso desaparece', () => {
    const espana = pantalla.zonas()[0];
    pantalla.alternarComodin(espana);
    pantalla.alternarComodin(espana);
    fixture.detectChanges();

    expect(problemas()).toEqual([]);
  });

  it('poner un país en dos zonas también bloquea', () => {
    pantalla.alternarPais(pantalla.zonas()[1], 'ES');
    fixture.detectChanges();

    expect(problemas().some(p => p.includes('está en dos zonas'))).toBeTrue();
    expect(botonGuardar().disabled).toBeTrue();
  });
});
