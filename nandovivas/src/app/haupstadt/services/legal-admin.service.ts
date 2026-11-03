import { Injectable, inject } from '@angular/core';
import {
  Firestore, collection, collectionData, doc, getDocs, orderBy, query,
  runTransaction, serverTimestamp,
} from '@angular/fire/firestore';
import { Observable, map } from 'rxjs';
import { DocumentoLegal, VersionLegal } from '../../interfaces/legal';

/**
 * Lectura y escritura de los textos legales, para Haupstadt.
 *
 * Va aparte del `LegalService` de la tienda a propósito. Aquel solo lee, y
 * decirlo en su cabecera no serviría de nada si luego le colgáramos métodos de
 * escritura: la tienda pública no tiene por qué llevar encima el código que
 * modifica sus propias condiciones de venta.
 */
@Injectable({ providedIn: 'root' })
export class LegalAdminService {
  private firestore = inject(Firestore);
  private coleccion = collection(this.firestore, 'legal');

  private aDocumento(id: string, datos: any): DocumentoLegal {
    return {
      id,
      titulo: datos?.titulo ?? '',
      etiqueta: datos?.etiqueta ?? '',
      cuerpo: datos?.cuerpo ?? '',
      orden: typeof datos?.orden === 'number' ? datos.orden : 99,
      activo: datos?.activo !== false,
      actualizado:
        typeof datos?.actualizado?.toDate === 'function'
          ? datos.actualizado.toDate().toISOString()
          : null,
    };
  }

  /**
   * Todos los documentos, incluidos los desactivados.
   *
   * No se usa `orderBy('orden')` como en la tienda, y es deliberado: en
   * Firestore, una consulta ordenada por un campo **deja fuera** los documentos
   * que no lo tengan. En la tienda eso da igual porque esos documentos están a
   * medias; aquí sería justo al revés —el que le falta un campo es el que hay
   * que arreglar— y desaparecería de la lista sin decir nada.
   */
  listar(): Observable<DocumentoLegal[]> {
    return collectionData(this.coleccion, { idField: 'id' }).pipe(
      map((docs: any[]) =>
        docs
          .map((d) => this.aDocumento(d.id, d))
          .sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))),
    );
  }

  /**
   * Guarda un documento dejando antes una copia de cómo estaba.
   *
   * Todo dentro de una transacción: o se archiva la versión anterior y se
   * escribe la nueva, o no pasa ninguna de las dos cosas. Si se hiciera en dos
   * pasos sueltos, un fallo entre medias dejaría el texto cambiado sin rastro
   * de lo que decía antes —que es precisamente lo que el historial existe para
   * evitar.
   *
   * La fecha la pone `serverTimestamp()` y no el navegador: si el reloj del
   * ordenador de quien edita estuviera mal, un documento legal acabaría
   * diciendo que se actualizó en 2019.
   */
  async guardar(documento: DocumentoLegal): Promise<void> {
    const ref = doc(this.firestore, 'legal', documento.id);

    await runTransaction(this.firestore, async (tx) => {
      const actual = await tx.get(ref);

      // La primera vez no hay nada que archivar. Y si el texto no ha cambiado
      // tampoco: una versión idéntica a la anterior solo ensucia el historial.
      if (actual.exists()) {
        const antes = actual.data() as any;
        const cambia =
          antes?.titulo !== documento.titulo || antes?.cuerpo !== documento.cuerpo;

        if (cambia) {
          tx.set(doc(collection(ref, 'versiones')), {
            titulo: antes?.titulo ?? '',
            cuerpo: antes?.cuerpo ?? '',
            guardado: antes?.actualizado ?? null,
            archivado: serverTimestamp(),
          });
        }
      }

      tx.set(ref, {
        titulo: documento.titulo,
        // Va aqui aunque el editor todavia no lo muestre. `tx.set` SIN `merge`
        // reemplaza el documento entero: sin esta linea, cualquier guardado
        // desde el panel borraria la etiqueta puesta desde la consola, y en
        // silencio.
        etiqueta: documento.etiqueta ?? '',
        cuerpo: documento.cuerpo,
        orden: documento.orden,
        activo: documento.activo,
        actualizado: serverTimestamp(),
      });
    });
  }

  /** El historial de un documento, lo más reciente primero. */
  async versiones(id: string): Promise<VersionLegal[]> {
    const ref = collection(doc(this.firestore, 'legal', id), 'versiones');
    const snap = await getDocs(query(ref, orderBy('archivado', 'desc')));

    return snap.docs.map((d) => {
      const datos = d.data() as any;
      return {
        id: d.id,
        titulo: datos?.titulo ?? '',
        cuerpo: datos?.cuerpo ?? '',
        guardado:
          typeof datos?.archivado?.toDate === 'function'
            ? datos.archivado.toDate().toISOString()
            : null,
      };
    });
  }
}
