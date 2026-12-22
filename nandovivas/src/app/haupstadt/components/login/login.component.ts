import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    recordar: [false]
  });

  isLoading = false;
  error = '';

  async submit() {
    if (this.form.invalid) return;
    this.isLoading = true;
    this.error = '';
    try {
      const { email, password, recordar } = this.form.value;
      await this.auth.login(email!, password!, recordar === true);
      this.router.navigate(['/haupstadt']);
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? 'desconocido';
      console.error('Fallo al iniciar sesión:', e);
      const credenciales = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'];
      this.error = credenciales.includes(codigo)
        ? 'Email o contraseña incorrectos.'
        : `No se pudo iniciar sesión (${codigo}).`;
    } finally {
      this.isLoading = false;
    }
  }
}
