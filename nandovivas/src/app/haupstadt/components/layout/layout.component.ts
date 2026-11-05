import { Component, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ConfirmarSalidaService } from '../../services/confirmar-salida.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './layout.component.html',
  styleUrl: './layout.component.css'
})
export class LayoutComponent {
  auth = inject(AuthService);
  /** Lo usa la plantilla para dibujar el aviso de cambios sin guardar. */
  salida = inject(ConfirmarSalidaService);

  logout() {
    this.auth.logout();
  }
}
