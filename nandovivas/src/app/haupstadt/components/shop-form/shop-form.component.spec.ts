import { TestBed, fakeAsync, tick, discardPeriodicTasks, flush } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { ShopFormComponent } from './shop-form.component';
import { ProductsService } from '../../../services/products.service';
import { StorageService } from '../../services/storage.service';

describe('ShopFormComponent al editar', () => {
  it('enseña la descripción y los detalles guardados aunque la pantalla se pinte tarde', fakeAsync(() => {
    const producto$ = new Subject<any>();
    TestBed.configureTestingModule({
      imports: [ShopFormComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'gorra' }) } } },
        { provide: ProductsService, useValue: {
          getProductById: () => producto$,
          getShopSettings: () => of(null),
          checkSlugExists: async () => null,
        } },
        { provide: StorageService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ShopFormComponent);
    fixture.detectChanges();

    producto$.next({ name: 'Gorra', description: 'Texto guardado', details: 'Algodón' });
    // En la web publicada el repintado llega DESPUÉS de los temporizadores a cero.
    tick();
    fixture.detectChanges();

    const editores = fixture.nativeElement.querySelectorAll('.rich-editor');
    expect(editores[0].textContent).toContain('Texto guardado');
    expect(editores[1].textContent).toContain('Algodón');
    flush();
  }));
});
