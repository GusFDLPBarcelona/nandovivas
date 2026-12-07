import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { ɵAngularFireSchedulers } from '@angular/fire';
import { Observable, firstValueFrom } from 'rxjs';
import { authGuard } from './auth.guard';

// Solo se prueba el camino sin sesión. Comprobar que quien entra está en la
// colección `admins` exige un Firestore de verdad: la librería no acepta uno
// falso. Ese camino queda para un test con el emulador de Firebase.
//
// Y conviene tenerlo claro: el guardia es la puerta de la pantalla, no la caja
// fuerte. Lo que protege los datos son las reglas de Firestore
// (firestore.rules), que comprueban la misma lista `admins` en el servidor.
describe('authGuard', () => {
  // Un Auth de mentira sin nadie dentro. authState() le pregunta quién hay
  // llamando a onAuthStateChanged, y este contesta «nadie».
  const authSinSesion = {
    onAuthStateChanged: (siguiente: (usuario: null) => void) => {
      siguiente(null);
      return () => {};
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: authSinSesion },
        { provide: Firestore, useValue: {} },
      ],
    });
    // En la app lo crea provideFirebaseApp al arrancar. AngularFire lo busca en
    // una variable global para ejecutar sus llamadas dentro y fuera de la zona
    // de Angular; sin él, cualquier función suya lanza un error.
    TestBed.inject(ɵAngularFireSchedulers);
  });

  it('sin sesión iniciada, manda a la pantalla de entrada', async () => {
    const resultado = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Observable<boolean | UrlTree>;

    const destino = await firstValueFrom(resultado);
    const router = TestBed.inject(Router);

    expect(destino instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(destino as UrlTree)).toBe('/haupstadt/login');
  });
});
