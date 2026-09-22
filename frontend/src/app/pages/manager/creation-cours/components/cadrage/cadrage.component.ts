import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({ selector: 'app-cadrage-cours', standalone: true, imports: [FormsModule], templateUrl: './cadrage.component.html' })
export class CadrageComponent {
  @Input() objectifs = '';
  @Input() publicCible = '';
  @Input() niveau = '';
  @Input() ton = '';
  @Input() generationEnCours = false;
  @Input() arborescenceGeneree = false;
  @Input() demandeIa = '';
  @Output() objectifsChange = new EventEmitter<string>();
  @Output() publicCibleChange = new EventEmitter<string>();
  @Output() niveauChange = new EventEmitter<string>();
  @Output() tonChange = new EventEmitter<string>();
  @Output() demandeIaChange = new EventEmitter<string>();
  @Output() generationDemandee = new EventEmitter<void>();
}
