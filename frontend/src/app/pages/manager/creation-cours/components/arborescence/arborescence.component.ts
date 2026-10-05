import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { ModuleCours } from '../../creation-cours.models';

@Component({
  selector: 'app-arborescence-cours',
  standalone: true,
  templateUrl: './arborescence.component.html',
  styleUrl: './arborescence.component.scss',
})
export class ArborescenceComponent implements OnChanges {
  @Input() modules: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() arborescenceGeneree = false;
  @Output() leconSelectionnee = new EventEmitter<string>();

  modulesOuverts = new Set<string>();

  ngOnChanges(): void {
    if (!this.modulesOuverts.size) {
      this.modulesOuverts = new Set(this.modules.map((module) => module.code));
    }
  }

  toggleModule(code: string): void {
    if (this.modulesOuverts.has(code)) {
      this.modulesOuverts.delete(code);
    } else {
      this.modulesOuverts.add(code);
    }
  }
}
