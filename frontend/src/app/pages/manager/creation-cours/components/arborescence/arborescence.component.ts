import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ModuleCours } from '../../creation-cours.models';

@Component({
  selector: 'app-arborescence-cours',
  standalone: true,
  imports: [CommonModule, FormsModule, CdkDrag, CdkDragHandle, CdkDropList],
  templateUrl: './arborescence.component.html',
  styleUrl: './arborescence.component.scss',
})
export class ArborescenceComponent {
  @Input() modules: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Output() leconSelectionnee = new EventEmitter<string>();
  @Output() titreModifie = new EventEmitter<{ type: 'module' | 'lecon'; code: string; titre: string }>();
  @Output() leconAjoute = new EventEmitter<string>();
  @Output() sousChapitreAjoute = new EventEmitter<string>();
  @Output() moduleSupprime = new EventEmitter<string>();
  @Output() leconSupprime = new EventEmitter<{ moduleCode: string; leconCode: string }>();
  modulesOuverts = new Set<string>();
  elementEnEdition: { type: 'module' | 'lecon'; code: string } | null = null;
  titreEnEdition = '';

  ngOnChanges(): void {
    if (!this.modulesOuverts.size) {
      this.modulesOuverts = new Set(this.modules.map((module) => module.code));
    }
  }

  toggleModule(code: string): void {
    if (this.modulesOuverts.has(code)) this.modulesOuverts.delete(code);
    else this.modulesOuverts.add(code);
  }

  commencerEdition(type: 'module' | 'lecon', code: string, titre: string, event: Event): void {
    event.stopPropagation();
    this.elementEnEdition = { type, code };
    this.titreEnEdition = titre;
  }

  terminerEdition(event: Event): void {
    event.stopPropagation();
    const element = this.elementEnEdition;
    const titre = this.titreEnEdition.trim();
    if (element && titre) {
      this.titreModifie.emit({ ...element, titre });
    }
    this.annulerEdition();
  }

  annulerEdition(): void {
    this.elementEnEdition = null;
    this.titreEnEdition = '';
  }

  estEnEdition(type: 'module' | 'lecon', code: string): boolean {
    return this.elementEnEdition?.type === type && this.elementEnEdition.code === code;
  }

}
