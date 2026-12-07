import { renderizarMarkdown } from './markdown';

describe('renderizarMarkdown', () => {
  describe('lo que admite', () => {
    it('devuelve vacío si no hay texto', () => {
      expect(renderizarMarkdown('')).toBe('');
    });

    it('convierte ## en h2 y ### en h3', () => {
      expect(renderizarMarkdown('## Cookies')).toBe('<h2>Cookies</h2>');
      expect(renderizarMarkdown('### Analíticas')).toBe('<h3>Analíticas</h3>');
    });

    it('no admite h1: el título de la página ya lo pone el componente', () => {
      expect(renderizarMarkdown('# Grande')).toBe('<p># Grande</p>');
    });

    it('separa párrafos con una línea en blanco y respeta el salto simple', () => {
      expect(renderizarMarkdown('Uno\nsigue\n\nDos')).toBe('<p>Uno<br>sigue</p><p>Dos</p>');
    });

    it('acepta los saltos de línea de Windows', () => {
      expect(renderizarMarkdown('Uno\r\n\r\nDos')).toBe('<p>Uno</p><p>Dos</p>');
    });

    it('hace una lista solo si todas las líneas empiezan por guion', () => {
      expect(renderizarMarkdown('- uno\n- dos')).toBe('<ul><li>uno</li><li>dos</li></ul>');
      expect(renderizarMarkdown('Precio:\n- 25 €')).toBe('<p>Precio:<br>- 25 €</p>');
    });

    it('resuelve la negrita antes que la cursiva', () => {
      expect(renderizarMarkdown('**fuerte** y *suave*')).toBe(
        '<p><strong>fuerte</strong> y <em>suave</em></p>',
      );
    });

    it('convierte un enlace https y lo abre en otra pestaña', () => {
      expect(renderizarMarkdown('[Stripe](https://stripe.com)')).toBe(
        '<p><a href="https://stripe.com" target="_blank" rel="noopener noreferrer">Stripe</a></p>',
      );
    });

    it('hace copiable un correo escrito tal cual', () => {
      expect(renderizarMarkdown('info@nandovivas.com')).toBe(
        '<p><span class="copiar">info@nandovivas.com</span></p>',
      );
    });
  });

  describe('correos y enlaces juntos', () => {
    // Encontrado al escribir estos tests: el correo se convertía en <span>
    // también dentro del href, y el enlace salía roto.
    it('no toca un correo que va dentro de la dirección de un enlace', () => {
      expect(renderizarMarkdown('[escríbenos](https://wa.me/34600?text=hola@nandovivas.com)')).toBe(
        '<p><a href="https://wa.me/34600?text=hola@nandovivas.com" target="_blank" rel="noopener noreferrer">escríbenos</a></p>',
      );
    });

    it('deja como texto normal un correo que es el texto de un enlace', () => {
      expect(renderizarMarkdown('[info@nandovivas.com](https://nandovivas.com)')).toBe(
        '<p><a href="https://nandovivas.com" target="_blank" rel="noopener noreferrer">info@nandovivas.com</a></p>',
      );
    });

    it('sigue haciendo copiable el correo que va fuera del enlace', () => {
      expect(renderizarMarkdown('[web](https://nandovivas.com) o info@nandovivas.com')).toBe(
        '<p><a href="https://nandovivas.com" target="_blank" rel="noopener noreferrer">web</a> o <span class="copiar">info@nandovivas.com</span></p>',
      );
    });
  });

  describe('seguridad: quien escribe el texto no puede meter código', () => {
    it('escribe <script> como texto en lugar de ejecutarlo', () => {
      const html = renderizarMarkdown('<script>alert(1)</script>');

      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;');
    });

    it('no convierte en enlace un javascript:', () => {
      const html = renderizarMarkdown('[pulsa](javascript:alert(1))');

      expect(html).not.toContain('<a');
    });

    it('no deja salir del href con unas comillas', () => {
      const html = renderizarMarkdown('[x](https://a.com" onclick="alert(1))');

      // Las comillas llegan escapadas, así que el atributo nunca se cierra
      // antes de tiempo y no nace un onclick de verdad.
      expect(html).not.toContain('onclick="');
    });

    it('no acepta etiquetas disfrazadas dentro de la negrita', () => {
      const html = renderizarMarkdown('**<img src=x onerror=alert(1)>**');

      expect(html).not.toContain('<img');
    });
  });
});
