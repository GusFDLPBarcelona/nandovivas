import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { WelcomeFormComponent } from './welcome-form.component';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { StorageService } from '../../services/storage.service';

describe('WelcomeFormComponent al editar', () => {
  it('deja de decir «Cargando…» aunque el dato llegue sin avisar a Angular', async () => {
    const imagen$ = new Subject<any>();
    TestBed.configureTestingModule({
      imports: [WelcomeFormComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'kimly' }) } } },
        { provide: WellcomeGalleryService, useValue: { getGalleryItemById: () => imagen$ } },
        { provide: StorageService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(WelcomeFormComponent);
    fixture.autoDetectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cargando');

    // Firestore puede contestar desde fuera de la zona de Angular.
    TestBed.inject(NgZone).runOutsideAngular(() => imagen$.next({ title: 'Kimly', image_path: 'data:,' }));
    await new Promise(resolver => setTimeout(resolver, 100));

    expect(fixture.nativeElement.textContent).not.toContain('Cargando');
  });
});
