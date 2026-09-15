import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-catalog-view',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './catalog-view.component.html',
  styleUrl: './catalog-view.component.scss',
})
export class CatalogViewComponent {}
