import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { ProjectsService } from '../../../services/projects.service';
import { WellcomeGalleryService } from '../../../services/wellcome_gallery.service';
import { ProductsService } from '../../../services/products.service';
import { ShippingService } from '../../../services/shipping.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent {
  private projectsService = inject(ProjectsService);
  private galleryService  = inject(WellcomeGalleryService);
  private productsService = inject(ProductsService);
  private shippingService = inject(ShippingService);

  projectCount = toSignal(
    this.projectsService.getProjects().pipe(map(p => p.length)),
    { initialValue: 0 }
  );

  carouselCount = toSignal(
    this.galleryService.getGalleryItems().pipe(map(g => g.length)),
    { initialValue: 0 }
  );

  productCount = toSignal(
    this.productsService.getProducts().pipe(map(ps => ps.filter(p => p.active).length)),
    { initialValue: 0 }
  );

  shippingZoneCount = toSignal(
    this.shippingService.getSettings().pipe(map(s => s?.zonas?.length ?? 0)),
    { initialValue: 0 }
  );
}
