import { Component, OnInit, HostListener, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { LegalService } from '../../services/legal.service';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { ToastService } from '../../services/toast.service';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';

@Component({
  selector: 'app-contact',
  standalone: true,
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.css'],
  imports: [
	CommonModule,
	MatButtonModule,
	ReactiveFormsModule,
	RouterLink,
  ],
})
export class ContactComponent implements OnInit {
  private toast = inject(ToastService);
  private http = inject(HttpClient);
  showEmailForm = false;

  /**
   * Adonde lleva el enlace PRIVACY & COOKIES de la cabecera.
   *
   * A `cookies`, no al primero por orden. Quien pulsa esto esta mirando el
   * trabajo de Nando, no comprando: aterrizar en «Shipping & Returns»
   * --que es el primero-- desconcierta, y ademas unas condiciones de venta no
   * le afectan. Las cookies si: se aplican por el mero hecho de navegar.
   *
   * Desde cualquier documento, la fila de navegacion de esa pagina ofrece los
   * otros cuatro, asi que no se pierde acceso a nada.
   *
   * El respaldo al primero por orden es para el dia que Nando desactive
   * `cookies` desde el panel: sin el, el enlace llevaria a una pagina que
   * dice «no encontramos eso».
   *
   * Importa mas de lo que parece: el pie con los enlaces legales solo sale en
   * la zona de tienda, asi que en el portfolio y en la home ESTE es el unico
   * camino a la privacidad y al aviso legal.
   */
  enlaceLegal = toSignal(
	inject(LegalService).listar().pipe(
	  map((docs) => docs.find((d) => d.id === 'cookies')?.id ?? docs[0]?.id ?? null),
	  catchError(() => of(null)),
	),
	{ initialValue: null as string | null },
  );
  emailForm!: FormGroup;
  state: 'form' | 'success' | 'error' = 'form';
  isMobile = window.innerWidth <= 767;
  isSending = false;

  constructor(
	private bottomSheet: MatBottomSheet,
	private fb: FormBuilder
  ) { }

  ngOnInit(): void {
	this.checkViewport();
	this.emailForm = this.fb.group({
	  fromEmail: [
		'',
		[
		  Validators.required,
		  Validators.pattern(/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/)
		]
	  ],
	  subject: ['', [Validators.required, Validators.maxLength(100)]],
	  message: ['', [Validators.required, Validators.maxLength(500)]]
	});
  }

  @HostListener('window:resize')
  onResize() {
	this.checkViewport();
  }

  private checkViewport() {
	this.isMobile = window.innerWidth <= 767;
  }

closeContact(): void {
  // Si hay un overlay abierto, lo cerramos pero no cerramos el bottom sheet
  if (this.showEmailForm) {
    this.showEmailForm = false;
    this.state = 'form';
    this.emailForm.reset();
    this.emailForm.markAsPristine();
  } else {
    // Si no hay overlay, cerramos el bottom sheet
    this.bottomSheet.dismiss();
  }
}

  /**
   * Cierra la hoja al irse a un texto legal.
   *
   * No lo hace Material solo. Su `closeOnNavigation` escucha el `popstate`
   * del navegador --atras y adelante--, no una navegacion con `routerLink`,
   * asi que sin esto la hoja se queda abierta encima de la pagina legal
   * recien cargada: tapa justo lo que el usuario acaba de pedir, y lo que
   * ensena --el correo, la bio, los clientes-- no tiene que ver con donde
   * esta.
   */
  irALegal(): void {
	this.bottomSheet.dismiss();
  }

  // ===== MÉTODOS DE NAVEGACIÓN SIMPLIFICADOS =====
  openEmailModal(): void {
	// Cambio directo sin animaciones
	this.showEmailForm = true;
  }

  closeEmailForm(): void {
	this.showEmailForm = false;
	this.emailForm.reset();
	this.emailForm.markAsPristine();
  }

  // ===== FORMULARIO =====
  async sendEmail(): Promise<void> {
	if (this.emailForm.invalid) {
	  this.emailForm.markAllAsTouched();
	  return;
	}

	this.isSending = true;
	const url = 'https://us-central1-nando-vivas.cloudfunctions.net/sendContactEmail';
	try {
	  await lastValueFrom(this.http.post(url, this.emailForm.value));
	  this.state = 'success';
	  this.toast.showSuccess('Mensaje enviado correctamente.');
	  setTimeout(() => {
		this.showEmailForm = false;
		this.state = 'form';
		this.emailForm.reset();
		this.emailForm.markAsPristine();
	  }, 2000);
	} catch (error) {
	  this.state = 'error';
	  this.toast.showError('Error al enviar el mensaje. Inténtalo de nuevo.');
	} finally {
	  this.isSending = false;
	}
  }

  cancel(): void {
	this.closeEmailForm();
  }

  retry(): void {
	this.state = 'form';
	this.emailForm.reset();
  }

  // ===== UTILIDADES =====
  hasText(): boolean {
	return (
	  this.emailForm.get('fromEmail')?.value?.trim() ||
	  this.emailForm.get('subject')?.value?.trim() ||
	  this.emailForm.get('message')?.value?.trim()
	);
  }

  get fromEmail() {
	return this.emailForm.get('fromEmail')!;
  }

  get subject() {
	return this.emailForm.get('subject')!;
  }

  get message() {
	return this.emailForm.get('message')!;
  }
}