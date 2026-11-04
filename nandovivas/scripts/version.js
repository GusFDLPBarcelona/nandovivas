/**
 * Escribe `public/version.json` antes de cada compilacion.
 *
 * ── Para que sirve ──
 *
 * Para saber QUE hay publicado sin tener que investigarlo. El 4 de noviembre
 * de 2026 se perdieron veinte minutos averiguando por que la web no tenia las
 * paginas legales: resulto que el ultimo despliegue del hosting era del 16 de
 * septiembre y siete semanas de trabajo no habian salido del portatil. La
 * pista la dio un «We're building!» que ya no existia en el codigo.
 *
 * Con esto, la pregunta se responde con una peticion:
 *
 *     nandovivas.com/version.json
 *
 * Funciona porque las rutas de la aplicacion las reescribe Firebase a
 * `index.html`, pero un archivo real de `public/` se sirve tal cual. Si la
 * respuesta es JSON, dice la verdad; si es HTML, esa build es anterior a esto.
 *
 * ── Que NO lleva ──
 *
 * `public/` es publico: cualquiera puede leer este archivo. Lleva solo el
 * commit y la fecha. Nada de rutas del disco, ramas ni correos. No es un
 * riesgo anadido --el JavaScript de una SPA ya viaja entero al navegador de
 * cada visitante-- pero no hay motivo para regalar mas de lo necesario.
 *
 * El campo `limpio` avisa de algo que no se ve de otra forma: que lo
 * desplegado se compilo con cambios sin commitear, y por tanto el commit que
 * figura NO describe del todo lo que hay publicado.
 */
const { execSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

/** Ejecuta un comando de git y devuelve null si falla, sin romper la build. */
function git(orden) {
  try {
    return execSync(orden, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

const commit = git('git rev-parse --short HEAD');
const sucio = git('git status --porcelain');

const huella = {
  commit: commit || 'desconocido',
  limpio: sucio === '' ? true : sucio === null ? null : false,
  fecha: new Date().toISOString(),
};

const destino = join(__dirname, '..', 'public', 'version.json');
writeFileSync(destino, JSON.stringify(huella, null, 2) + '\n', 'utf8');

console.log(
  `version.json → ${huella.commit}${huella.limpio === false ? ' (con cambios sin commitear)' : ''}`,
);
