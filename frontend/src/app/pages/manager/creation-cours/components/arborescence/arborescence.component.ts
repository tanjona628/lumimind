import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService, ElementTitre } from '../../services/arborescence.service';

export interface ChangementArborescence {
  modules: ModuleCours[];
  selectionCode?: string;
  ouvrirEditeur?: boolean;
}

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
  @Input() titre = 'Arborescence';
  private modeLectureSeule = false;
  @Input()
  set lectureSeule(value: boolean) {
    this.modeLectureSeule = value;
    if (value) this.annulerEdition();
  }
  get lectureSeule(): boolean {
    return this.modeLectureSeule;
  }
  @Output() leconSelectionnee = new EventEmitter<string>();
  @Output() modulesChange = new EventEmitter<ChangementArborescence>();
  modulesOuverts = new Set<string>();
  elementEnEdition: { type: 'module' | 'lecon'; code: string } | null = null;
  titreEnEdition = '';

  constructor(private readonly arborescenceService: ArborescenceService) {}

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
    if (this.lectureSeule) return;
    event.stopPropagation();
    this.elementEnEdition = { type, code };
    this.titreEnEdition = titre;
  }

  terminerEdition(event: Event): void {
    if (this.lectureSeule) return;
    event.stopPropagation();
    const element = this.elementEnEdition;
    const titre = this.titreEnEdition.trim();
    if (element && titre) {
      this.emettreChangement(
        this.arborescenceService.mettreAJourTitre(this.modules, { ...element, titre }),
      );
    }
    this.annulerEdition();
  }

  ajouterLecon(moduleCode: string): void {
    if (this.lectureSeule || !this.modules.some((module) => module.code === moduleCode)) return;
    const modules = this.arborescenceService.ajouterLecon(this.modules, moduleCode);
    this.modulesOuverts.add(moduleCode);
    this.emettreChangement(modules, this.arborescenceService.premiereLecon(modules, moduleCode), true);
  }

  ajouterSousChapitre(parentCode: string): void {
    if (this.lectureSeule) return;
    const modules = this.arborescenceService.ajouterSousChapitre(this.modules, parentCode);
    const parent = this.arborescenceService
      .aplatirLecons(modules.flatMap((module) => module.lecons))
      .find((lecon) => lecon.code === parentCode);
    const nouveauCode = parent?.sousChapitres?.at(-1)?.code;
    if (!nouveauCode) return;
    const segments = parentCode.split('.');
    while (segments.length > 1) {
      segments.pop();
      this.modulesOuverts.add(segments.join('.'));
    }
    this.modulesOuverts.add(parentCode);
    this.emettreChangement(modules, nouveauCode, true);
  }

  supprimerModule(moduleCode: string, event: Event): void {
    if (this.lectureSeule) return;
    event.stopPropagation();
    const modules = this.arborescenceService.supprimerModule(
      this.modules,
      moduleCode,
      this.selectionCode,
    );
    this.emettreChangement(modules, this.arborescenceService.premiereLecon(modules));
  }

  supprimerLecon(
    moduleCode: string,
    leconCode: string,
    event: Event,
  ): void {
    if (this.lectureSeule) return;
    event.stopPropagation();
    const resultat = this.arborescenceService.supprimerLecon(
      this.modules,
      moduleCode,
      leconCode,
      this.selectionCode,
    );
    this.emettreChangement(resultat.modules, resultat.selectionCode);
  }

  private emettreChangement(
    modules: ModuleCours[],
    selectionCode?: string,
    ouvrirEditeur = false,
  ): void {
    if (this.lectureSeule) return;
    this.modulesChange.emit({ modules, selectionCode, ouvrirEditeur });
  }

  annulerEdition(): void {
    this.elementEnEdition = null;
    this.titreEnEdition = '';
  }

  estEnEdition(type: 'module' | 'lecon', code: string): boolean {
    return this.elementEnEdition?.type === type && this.elementEnEdition.code === code;
  }

}
