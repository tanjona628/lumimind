import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-grille-catalogue',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './grille-catalogue.component.html',
  styleUrl: './grille-catalogue.component.scss',
})
export class GrilleCatalogueComponent {}
