import { conflictosEntreZonas, resolverZona } from './zonas-envio';
import { ZonaEnvio } from '../interfaces/shipping';
import { TARIFAS_INICIALES } from '../services/shipping.service';

// Fabrica una zona con un solo servicio: aquí solo importa a qué países cubre.
function zona(id: string, paises: string[], cpPrefijos?: string[]): ZonaEnvio {
  return {
    id,
    nombre: id,
    paises,
    cpPrefijos,
    servicios: [{ id: 's', nombre: 'Envío', precio: 1, plazo: '', entregaEnPunto: false }],
  };
}

describe('resolverZona', () => {
  describe('con las tarifas de arranque de la tienda', () => {
    const zonas = TARIFAS_INICIALES.zonas;
    const destino = (pais: string) => resolverZona(zonas, pais)?.id;

    it('manda España a la zona España', () => {
      expect(destino('ES')).toBe('es');
    });

    it('manda Francia a la zona de InPost y el Reino Unido al resto de Europa', () => {
      expect(destino('FR')).toBe('eu-inpost');
      expect(destino('GB')).toBe('eu-resto');
    });

    it('manda Argentina al resto del mundo', () => {
      expect(destino('AR')).toBe('mundo');
    });

    it('no distingue mayúsculas en el código de país', () => {
      expect(destino('es')).toBe('es');
    });

    it('sin país elegido, cae en el comodín', () => {
      expect(destino('')).toBe('mundo');
    });
  });

  describe('prefijos de código postal', () => {
    // Canarias es España, pero tiene otra tarifa. Va DESPUÉS en la lista a
    // propósito: el prefijo tiene que ganar por ser más concreto, no por orden.
    const zonas = [zona('peninsula', ['ES']), zona('canarias', ['ES'], ['35', '38'])];

    it('un código postal de Canarias va a Canarias', () => {
      expect(resolverZona(zonas, 'ES', '35001')?.id).toBe('canarias');
      expect(resolverZona(zonas, 'ES', '38400')?.id).toBe('canarias');
    });

    it('el resto de España va a la península', () => {
      expect(resolverZona(zonas, 'ES', '08001')?.id).toBe('peninsula');
    });

    it('ignora los espacios que escriba el cliente', () => {
      expect(resolverZona(zonas, 'ES', ' 35 001 ')?.id).toBe('canarias');
    });

    it('un prefijo solo vale para su país: el 35000 de Francia no es Canarias', () => {
      const conFrancia = [...zonas, zona('francia', ['FR'])];

      expect(resolverZona(conFrancia, 'FR', '35000')?.id).toBe('francia');
    });
  });

  describe('sin comodín', () => {
    it('devuelve null para un país que no está en ninguna zona', () => {
      // El checkout lo muestra como «no enviamos a tu país».
      expect(resolverZona([zona('es', ['ES'])], 'AR')).toBeNull();
    });
  });

  describe('la trampa del comodín (noviembre de 2026)', () => {
    // La zona España llevaba el comodín marcado además de «Resto del mundo».
    // Con dos comodines gana el primero de la lista, y el checkout ofrecía a
    // Argentina un envío nacional a 5,50 € en lugar del internacional a 25 €.
    // Se corrigió en los datos. Este test deja escrito por qué no puede haber
    // dos: la función no sabe elegir entre ellos.
    it('con dos comodines gana el primero de la lista, sea cual sea', () => {
      const zonas = [zona('es', ['ES', '*']), zona('mundo', ['*'])];

      expect(resolverZona(zonas, 'AR')?.id).toBe('es');
    });

    it('con un solo comodín, Argentina va donde debe', () => {
      const zonas = [zona('es', ['ES']), zona('mundo', ['*'])];

      expect(resolverZona(zonas, 'AR')?.id).toBe('mundo');
    });
  });
});

describe('conflictosEntreZonas', () => {
  it('no encuentra nada en las tarifas de arranque', () => {
    expect(conflictosEntreZonas(TARIFAS_INICIALES.zonas)).toEqual([]);
  });

  it('avisa si el comodín está en dos zonas, y dice cuáles', () => {
    const avisos = conflictosEntreZonas([zona('España', ['ES', '*']), zona('Resto del mundo', ['*'])]);

    expect(avisos.length).toBe(1);
    expect(avisos[0]).toContain('España, Resto del mundo');
  });

  it('avisa si un país está en dos zonas, con su nombre', () => {
    const avisos = conflictosEntreZonas(
      [zona('Europa Zona 1', ['RO', 'FR']), zona('Europa Zona 2', ['RO'])],
      codigo => (codigo === 'RO' ? 'Rumanía' : codigo),
    );

    expect(avisos).toEqual(['Rumanía está en dos zonas: Europa Zona 1, Europa Zona 2. Quítalo de una.']);
  });

  it('deja que una zona con prefijos comparta país: Canarias y España', () => {
    expect(conflictosEntreZonas([zona('España', ['ES']), zona('Canarias', ['ES'], ['35', '38'])])).toEqual([]);
  });
});
