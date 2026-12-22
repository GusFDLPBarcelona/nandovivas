import { Injectable, inject, signal, computed } from '@angular/core';
import {
  Auth, signInWithEmailAndPassword, signOut, onAuthStateChanged, User,
} from '@angular/fire/auth';
// Estos tres se importan del SDK directo: el envoltorio de @angular/fire trata
// las constantes de persistencia como funciones y falla con «cannot be invoked
// without 'new'».
import { setPersistence, browserLocalPersistence, browserSessionPersistence } from 'firebase/auth';
import { Router } from '@angular/router';

@Injectable()
export class AuthService {
  private auth = inject(Auth);
  private router = inject(Router);

  // Signal con el usuario actual — null si no hay sesión
  readonly currentUser = signal<User | null>(null);

  // Se recalcula automáticamente cuando currentUser cambia
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  constructor() {
    // Firebase avisa cada vez que cambia el estado de auth (login, logout, recarga de página)
    onAuthStateChanged(this.auth, (user) => {
      this.currentUser.set(user);
    });
  }

  /**
   * `recordar`: la sesión sobrevive a cerrar el navegador (este dispositivo). Sin
   * marcar, se cierra con la pestaña: lo que conviene en un ordenador ajeno. Se
   * fija ANTES de iniciar sesión, porque Firebase guarda la sesión donde diga
   * la persistencia en ese momento.
   */
  async login(email: string, password: string, recordar = false): Promise<void> {
    await setPersistence(this.auth, recordar ? browserLocalPersistence : browserSessionPersistence);
    await signInWithEmailAndPassword(this.auth, email, password);
  }

  async logout(): Promise<void> {
    await signOut(this.auth);
    this.router.navigate(['/haupstadt/login']);
  }
}
