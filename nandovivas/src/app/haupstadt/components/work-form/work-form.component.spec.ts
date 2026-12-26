import { TestBed, fakeAsync, tick, flush } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { WorkFormComponent } from './work-form.component';
import { ProjectsService } from '../../../services/projects.service';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { StorageService } from '../../services/storage.service';

describe('WorkFormComponent al editar', () => {
  it('enseña la descripción y los créditos guardados aunque la pantalla se pinte tarde', fakeAsync(() => {
    const proyecto$ = new Subject<any>();
    TestBed.configureTestingModule({
      imports: [WorkFormComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'mester' }) } } },
        { provide: ProjectsService, useValue: {
          getProjectById: () => proyecto$,
          getProjects: () => of([]),
          checkSlugExists: async () => null,
        } },
        { provide: WellcomeGalleryService, useValue: {} },
        { provide: StorageService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(WorkFormComponent);
    fixture.detectChanges();

    proyecto$.next({ title: 'Mester', client: 'UCLA', description: 'Texto guardado', credits: 'Editor' });
    tick();
    fixture.detectChanges();
    flush();

    const editores = fixture.nativeElement.querySelectorAll('.rich-editor');
    expect(editores[0].textContent).toContain('Texto guardado');
    expect(editores[1].textContent).toContain('Editor');
  }));
});
