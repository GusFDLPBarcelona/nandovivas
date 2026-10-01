import { Injectable } from '@angular/core';
import { Appearance, Stripe, loadStripe } from '@stripe/stripe-js';
import { environment } from '../../environments/environment';
import { CartItem } from '../interfaces/product';

/**
 * Comunicación con Stripe y con nuestra función de cobro.
 *
 * Vive aparte del componente del checkout a propósito: ese ya se ocupa del
 * formulario, de los pasos y de los avisos, y mezclar aquí la conversación con
 * la pasarela lo volvería difícil de seguir.
 *
 * Reparto de responsabilidades, que es lo importante de este archivo:
 *
 *  - El NAVEGADOR dice QUÉ se compra y adónde va.
 *  - El SERVIDOR decide CUÁNTO cuesta, leyendo los precios de Firestore.
 *  - STRIPE se queda con el número de tarjeta, que nunca pasa por nuestro
 *    código ni por nuestra base de datos.
 *
 * Por eso aquí no se calcula ningún importe. El desglose que devuelve la
 * función es solo para enseñarlo; el dinero que se cobra es el que ella fijó.
 */

/** Lo que el navegador manda para preparar un cobro. */
export interface PeticionCobro {
  items: { productId: string; size?: string; color?: string; quantity: number }[];
  country: string;
  postalCode: string;
  shippingServiceId: string;
  customer: { name: string; email: string; phone: string };
  address: { line1: string; line2: string; city: string };
  /** De un intento anterior. Si se manda, se reutiliza ese pedido en lugar de
   *  crear otro: quien vuelve atrás a corregir no debe generar pedidos nuevos. */
  orderId?: string;
}

/** Lo que devuelve la función cuando todo va bien. */
export interface RespuestaCobro {
  clientSecret: string;
  orderId: string;
  numero: string;
  desglose: {
    subtotalCentimos: number;
    envioCentimos: number;
    envioGratis: boolean;
    totalCentimos: number;
    zona: { id: string; nombre: string };
    servicio: { id: string; nombre: string; plazo: string };
  };
}

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private stripe?: Promise<Stripe | null>;

  /**
   * Carga la librería de Stripe una sola vez y bajo demanda.
   *
   * Bajo demanda porque son unos cuantos kilobytes que solo necesita quien
   * llega a pagar: cargarlos en el arranque los pagaría también quien solo
   * viene a mirar fotos. Y una sola vez porque la promesa se guarda, así que
   * entrar y salir del paso del pago no vuelve a descargar nada.
   */
  cargarStripe(): Promise<Stripe | null> {
    this.stripe ??= loadStripe(environment.stripePublishableKey);
    return this.stripe;
  }

  /**
   * Pide a nuestra función que prepare el cobro.
   *
   * Devuelve el `clientSecret`, que es el permiso con el que el navegador podrá
   * confirmar ese pago concreto y ningún otro.
   *
   * Los errores llegan con el mensaje que escribió la función, ya en inglés y
   * pensado para el cliente: sin stock, destino sin envío, datos incompletos.
   * Se lanzan como excepción para que quien llame decida dónde enseñarlos.
   */
  async prepararCobro(peticion: PeticionCobro): Promise<RespuestaCobro> {
    let respuesta: Response;
    try {
      respuesta = await fetch(environment.createPaymentIntentUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(peticion),
      });
    } catch {
      // Sin conexión, o la función caída. No hay mensaje del servidor que dar.
      throw new Error('We couldn\'t reach the payment service. Please try again.');
    }

    const datos = await respuesta.json().catch(() => ({}));

    if (!respuesta.ok) {
      const error = new Error(datos?.error ?? 'We couldn\'t start the payment. Please try again.');
      // El 409 de stock señala el producto: el checkout lo usa para resaltar su
      // línea en el resumen, que dice más que cualquier frase.
      (error as any).productId = datos?.productId;
      throw error;
    }

    return datos as RespuestaCobro;
  }

  /**
   * El aspecto de los campos de la pasarela.
   *
   * Hay que pasárselo explícitamente porque esos campos viven dentro de un
   * iframe del dominio de Stripe: nuestro CSS no llega hasta ahí. Esa frontera
   * es justamente lo que hace que el número de tarjeta no pase nunca por
   * nuestro código, así que el precio a pagar es describir los estilos aquí.
   *
   * Los valores salen de `variables.css` y de los campos del checkout, para que
   * el formulario de la tarjeta no parezca pegado de otra web.
   */
  apariencia(): Appearance {
    return {
      theme: 'stripe',
      variables: {
        colorPrimary: '#1a1a1a',
        colorBackground: '#c7c7c7',
        colorText: '#1a1a1a',
        colorDanger: '#cc0000',
        fontFamily: 'Inter, sans-serif',
        fontSizeBase: '14px',
        spacingUnit: '4px',
        // Esquinas rectas: el sitio entero lo es, y una caja redondeada en
        // mitad del formulario se nota más que cualquier color.
        borderRadius: '0',
      },
      rules: {
        '.Input': {
          border: '1px solid #1a1a1a',
          boxShadow: 'none',
          padding: '11px 12px',
        },
        '.Input:focus': {
          outline: '2px solid #1a1a1a',
          outlineOffset: '-2px',
          boxShadow: 'none',
        },
        '.Input--invalid': {
          border: '1px solid #cc0000',
          boxShadow: 'none',
        },
        // Las etiquetas, como las nuestras: pequeñas, en versalitas y tenues.
        '.Label': {
          fontSize: '11px',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          opacity: '0.65',
          marginBottom: '5px',
        },
        '.Tab': {
          border: '1px solid #1a1a1a',
          boxShadow: 'none',
        },
        '.Tab--selected': {
          backgroundColor: '#1a1a1a',
          color: '#c7c7c7',
        },
      },
    };
  }

  /** Traduce el carrito a lo que espera la función: qué se compra, nunca cuánto
   *  cuesta. El precio lo pone ella. */
  itemsParaCobro(carrito: CartItem[]): PeticionCobro['items'] {
    return carrito.map(item => ({
      productId: item.productId,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
    }));
  }
}
