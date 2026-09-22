import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ModuleCours } from '../../creation-cours.models';

@Component({ selector: 'app-arborescence-cours', standalone: true, templateUrl: './arborescence.component.html' })
export class ArborescenceComponent {
  @Input() modules: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() arborescenceGeneree = false;
  @Output() leconSelectionnee = new EventEmitter<string>();
}
