import { Injector, inject, runInInjectionContext } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, authState } from '@angular/fire/auth';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { catchError, from, map, of, switchMap, take } from 'rxjs';

/**
 * Quién puede entrar en Haupstadt.
 *
 * Antes este guard comprobaba una sola cosa: que hubiera alguien con la sesión
 * iniciada. No comprobaba *quién*. Y como Firebase Authentication es una API
 * pública, con el registro de cuentas abierto cualquiera podía crearse una —sin
 * pasar por ninguna pantalla de esta web, que no tiene formulario de registro— y
 * entrar a ver pedidos, productos y tarifas.
 *
 * Ahora se pregunta por el nombre. La lista de quién manda vive en la colección
 * `admins` de Firestore, un documento por administrador con su UID de nombre, y
 * las mismas reglas que protegen la base de datos protegen esta puerta. Dar o
 * quitar acceso es crear o borrar un documento.
 *
 * ⚠️ Si la colección `admins` estuviera vacía, aquí no entraría nadie. Es el
 * comportamiento correcto —ante la duda, no se pasa— pero conviene saberlo.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const firestore = inject(Firestore);
  const router = inject(Router);
  // La consulta a Firestore ocurre más tarde, ya fuera del contexto de
  // inyección de Angular. Guardar el inyector y volver a entrar en él evita los
  // avisos de «Firebase API called outside injection context».
  const injector = inject(Injector);

  return authState(auth).pipe(
    take(1),
    switchMap((user) => {
      // Nadie ha iniciado sesión: a la pantalla de entrada.
      if (!user) return of(router.createUrlTree(['/haupstadt/login']));

      return runInInjectionContext(injector, () =>
        from(getDoc(doc(firestore, 'admins', user.uid))).pipe(
          map((snap) =>
            snap.exists()
              ? true
              // Sesión iniciada pero sin permiso: a la tienda, no al login.
              // Mandarle al login daría una vuelta infinita, porque ya ha
              // entrado: volvería a pasar por aquí y a rebotar otra vez.
              : router.createUrlTree(['/'])),
          // Si la consulta falla —sin red, reglas denegando— no se deja pasar.
          // Un guard que se abre cuando algo va mal no es un guard.
          catchError(() => of(router.createUrlTree(['/']))),
        ),
      );
    }),
  );
};
