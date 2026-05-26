import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, doc, docData, addDoc, updateDoc, deleteDoc, getDocs, query, where } from '@angular/fire/firestore';
import { Observable, from } from 'rxjs';
import { Project } from '../interfaces/project';

@Injectable({
  providedIn: 'root',
})
export class ProjectsService {
  private firestore = inject(Firestore);
  private projectsCollection = collection(this.firestore, 'projects');

  getProjects(): Observable<Project[]> {
    return collectionData(this.projectsCollection, { idField: 'id' }) as Observable<Project[]>;
  }

  getProjectById(id: string): Observable<Project | null> {
    return docData(doc(this.firestore, 'projects', id), { idField: 'id' }) as Observable<Project | null>;
  }

  createProject(data: Omit<Project, 'id' | 'matchesFilter'>): Promise<string> {
    return addDoc(this.projectsCollection, data).then(ref => ref.id);
  }

  updateProject(id: string, data: Partial<Omit<Project, 'id' | 'matchesFilter'>>): Promise<void> {
    return updateDoc(doc(this.firestore, 'projects', id), { ...data });
  }

  deleteProject(id: string): Promise<void> {
    return deleteDoc(doc(this.firestore, 'projects', id));
  }

  getProjectBySlug(slug: string): Observable<Project | null> {
    const q = query(this.projectsCollection, where('slug', '==', slug));
    return from(
      getDocs(q).then(snapshot => {
        if (snapshot.empty) return null;
        const d = snapshot.docs[0];
        return { id: d.id, ...d.data() } as Project;
      })
    );
  }

  // Devuelve el título del proyecto conflictivo si el slug ya está en uso, o null si está libre
  async checkSlugExists(slug: string, excludeId?: string): Promise<string | null> {
    const q = query(this.projectsCollection, where('slug', '==', slug));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const conflict = snapshot.docs.find(d => d.id !== excludeId);
    if (!conflict) return null;
    return (conflict.data() as any)['title'] ?? 'otro proyecto';
  }

  // Genera un slug legible a partir de un título
  static generateSlug(title: string): string {
    return title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')   // quita diacríticos (á→a, ñ→n…)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')      // elimina chars especiales
      .trim()
      .replace(/\s+/g, '-')              // espacios → guiones
      .replace(/-+/g, '-');              // guiones múltiples → uno
  }

}
