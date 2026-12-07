import { sanitizeRichText } from './rich-text-utils';

describe('sanitizeRichText', () => {
  describe('limpia lo que arrastra el pegado desde Word o una web', () => {
    it('devuelve vacío si no hay nada', () => {
      expect(sanitizeRichText('')).toBe('');
    });

    it('quita tipografías, tamaños y colores ajenos', () => {
      expect(sanitizeRichText('<p style="font-size:16px"><span style="color:red">Hola</span></p>')).toBe(
        '<p>Hola</p>',
      );
    });

    it('conserva negrita, cursiva y subrayado, sin atributos', () => {
      expect(sanitizeRichText('<b class="x">uno</b> <em style="y">dos</em> <u>tres</u>')).toBe(
        '<p><b>uno</b> <em>dos</em> <u>tres</u></p>',
      );
    });

    it('convierte los div del editor y los saltos dobles en párrafos', () => {
      expect(sanitizeRichText('<div>Uno</div><div>Dos</div>')).toBe('<p>Uno</p><p>Dos</p>');
      expect(sanitizeRichText('Uno<br><br>Dos')).toBe('<p>Uno</p><p>Dos</p>');
    });

    it('respeta un salto simple dentro de un párrafo', () => {
      expect(sanitizeRichText('Calle Mayor 1<br>Barcelona')).toBe('<p>Calle Mayor 1<br>Barcelona</p>');
    });

    it('descarta los párrafos vacíos y los saltos de los bordes', () => {
      // El espacio vertical lo decide el CSS del sitio, nunca el texto guardado.
      expect(sanitizeRichText('<p></p><p>&nbsp;</p><p><br>Hola<br></p>')).toBe('<p>Hola</p>');
    });
  });

  describe('seguridad: lo pegado no puede traer código', () => {
    it('quita los atributos de las etiquetas permitidas', () => {
      expect(sanitizeRichText('<b onclick="robar()">hola</b>')).toBe('<p><b>hola</b></p>');
    });

    it('quita las etiquetas no permitidas, scripts incluidos', () => {
      const html = sanitizeRichText('<script>robar()</script><img src=x onerror=robar()>');

      expect(html).not.toContain('<script');
      expect(html).not.toContain('<img');
    });

    it('no se deja engañar por una etiqueta partida', () => {
      expect(sanitizeRichText('<scr<script>ipt>robar()</script>')).not.toContain('<script');
    });

    // Encontrado al escribir estos tests: una etiqueta sin cerrar al final del
    // texto no la reconocía como etiqueta y pasaba entera. Al insertarla, el
    // navegador la cerraba con el </p> y nacía una imagen con onerror.
    it('neutraliza una etiqueta que llega sin cerrar', () => {
      const html = sanitizeRichText('<img src=x onerror=robar()//');

      expect(html).not.toContain('<img');
      expect(html).toBe('<p>&lt;img src=x onerror=robar()//</p>');
    });

    it('escribe como texto un < suelto', () => {
      expect(sanitizeRichText('a < b')).toBe('<p>a &lt; b</p>');
    });
  });
});
