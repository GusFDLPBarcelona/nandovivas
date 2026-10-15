import { Injectable, inject } from '@angular/core';
import {
  Firestore, collection, collectionData, doc, docData, query, where, orderBy,
} from '@angular/fire/firestore';
import { Observable, map } from 'rxjs';
import { DocumentoLegal } from '../interfaces/legal';

/**
 * Lectura de los documentos legales.
 *
 * Son públicos por definición —un aviso legal que no se puede leer no sirve de
 * nada—, así que se leen directamente de Firestore desde el navegador. No hace
 * falta una función de servidor como con los pedidos: ahí lo que se protegía
 * eran datos personales, y aquí no hay ninguno.
 *
 * Las escrituras viven en Haupstadt, no aquí: este servicio solo lee.
 */
@Injectable({ providedIn: 'root' })
export class LegalService {
  private firestore = inject(Firestore);
  private coleccion = collection(this.firestore, 'legal');

  /** Pasa de lo que guarda Firestore a lo que entiende la aplicación. */
  private aDocumento(id: string, datos: any): DocumentoLegal {
    return {
      id,
      titulo: datos?.titulo ?? '',
      cuerpo: datos?.cuerpo ?? '',
      orden: datos?.orden ?? 99,
      activo: datos?.activo !== false,
      // Las fechas de Firestore no son fechas de JavaScript.
      actualizado:
        typeof datos?.actualizado?.toDate === 'function'
          ? datos.actualizado.toDate().toISOString()
          : null,
    };
  }

  /**
   * Los documentos activos, en el orden en que deben salir en el pie.
   *
   * Es una escucha viva: si Nando publica un cambio, los enlaces del pie se
   * actualizan solos sin que nadie recargue.
   */
  listar(): Observable<DocumentoLegal[]> {
    const q = query(this.coleccion, where('activo', '==', true), orderBy('orden'));
    return collectionData(q, { idField: 'id' }).pipe(
      map((docs: any[]) => docs.map((d) => this.aDocumento(d.id, d))),
    );
  }

  /**
   * Uno concreto, por su identificador de la URL.
   *
   * Devuelve `null` si no existe o si está desactivado — desde fuera, un
   * documento retirado y uno que nunca existió son lo mismo.
   */
  obtener(id: string): Observable<DocumentoLegal | null> {
    return docData(doc(this.firestore, 'legal', id), { idField: 'id' }).pipe(
      map((datos: any) => {
        if (!datos) return null;
        const documento = this.aDocumento(datos.id ?? id, datos);
        return documento.activo ? documento : null;
      }),
    );
  }
}
