import { Injectable, inject } from '@angular/core';
import {
  Firestore, collection, collectionData, doc, docData,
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
      etiqueta: datos?.etiqueta ?? '',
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
   *
   * **Se filtra y se ordena en memoria, no en la consulta**, igual que hace el
   * servicio del panel. Aqui habia un `where('activo','==',true)` con un
   * `orderBy('orden')`, y daba cero resultados por dos motivos a la vez:
   *
   *   1. Combinar un filtro de igualdad con un `orderBy` sobre OTRO campo
   *      exige un indice compuesto en Firestore. No existia, porque esta
   *      consulta no se habia ejecutado nunca: el pie es su primer consumidor.
   *   2. `where('activo','==',true)` solo casa con booleanos de verdad,
   *      mientras que `aDocumento()` acepta como activo todo lo que no sea
   *      `false`. Un `activo` escrito a mano como texto en la consola hacia
   *      que la pagina suelta funcionara y la lista saliera vacia.
   *
   * Son cinco documentos: ordenarlos en el navegador no cuesta nada, y a
   * cambio no hay ningun indice que desplegar ni dos criterios de "activo"
   * que puedan discrepar. Ademas un `orderBy` deja fuera los documentos sin
   * ese campo, y aqui el que le falta uno es justo el que hay que ver.
   */
  listar(): Observable<DocumentoLegal[]> {
    return collectionData(this.coleccion, { idField: 'id' }).pipe(
      map((docs: any[]) =>
        docs
          .map((d) => this.aDocumento(d.id, d))
          .filter((d) => d.activo)
          .sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id)),
      ),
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
