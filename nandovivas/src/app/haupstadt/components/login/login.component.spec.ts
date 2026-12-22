import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LoginComponent } from './login.component';
import { AuthService } from '../../services/auth.service';

// El formulario de entrada del panel, con un AuthService falso.
describe('LoginComponent', () => {
  let login: jasmine.Spy;

  const montar = () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture;
  };

  const entrar = async (fixture: ReturnType<typeof montar>, recordar: boolean) => {
    const el: HTMLElement = fixture.nativeElement;
    const poner = (sel: string, valor: string) => {
      const campo = el.querySelector(sel) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    };
    poner('#email', 'nando@example.com');
    poner('#password', 'secreta');
    if (recordar) (el.querySelector('#recordar') as HTMLInputElement).click();
    fixture.detectChanges();
    await fixture.componentInstance.submit();
  };

  beforeEach(() => {
    login = jasmine.createSpy('login').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: { login } }],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('por defecto no recuerda el dispositivo', async () => {
    const fixture = montar();
    expect((fixture.nativeElement.querySelector('#recordar') as HTMLInputElement).checked).toBeFalse();

    await entrar(fixture, false);
    expect(login).toHaveBeenCalledOnceWith('nando@example.com', 'secreta', false);
  });

  it('con la casilla marcada pide que se recuerde', async () => {
    await entrar(montar(), true);
    expect(login).toHaveBeenCalledOnceWith('nando@example.com', 'secreta', true);
  });
});
