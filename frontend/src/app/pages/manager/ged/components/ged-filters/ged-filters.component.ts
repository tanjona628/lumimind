import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ParametrageOption } from '../../../../../core/models/parametrage.model';
import { PlpfSelectComponent } from '../../../components/plpf-select/plpf-select.component';

@Component({
  selector: 'app-ged-filters',
  standalone: true,
  imports: [FormsModule, PlpfSelectComponent],
  templateUrl: './ged-filters.component.html',
})
export class GedFiltersComponent {
  @Input() total = 0;
  @Input() erreur = '';
  @Input() recherche = '';
  @Input() processusOptions: ParametrageOption[] = [];
  @Input() lignesOptions: ParametrageOption[] = [];
  @Input() plansOptions: ParametrageOption[] = [];
  @Input() fonctionsOptions: ParametrageOption[] = [];
  @Input() filtreProcessus = '';
  @Input() filtreLigne = '';
  @Input() filtrePlan = '';
  @Input() filtreFonction = '';

  @Output() rechercheChange = new EventEmitter<string>();
  @Output() filtreProcessusChange = new EventEmitter<string>();
  @Output() filtreLigneChange = new EventEmitter<string>();
  @Output() filtrePlanChange = new EventEmitter<string>();
  @Output() filtreFonctionChange = new EventEmitter<string>();
}
