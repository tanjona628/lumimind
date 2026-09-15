import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-tableau-de-bord-manager',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './tableau-de-bord-manager.component.html',
  styleUrl: './tableau-de-bord-manager.component.scss',
})
export class TableauDeBordManagerComponent {}
