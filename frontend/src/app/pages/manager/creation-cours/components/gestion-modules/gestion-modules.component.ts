import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
} from '@angular/cdk/drag-drop';

import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { ArborescenceService, DepotCible, DepotSource } from '../../services/structure/arborescence.service';

interface ElementGlissable {
  type: 'module' | 'lecon';
  code: string;
}

@Component({
  selector: 'app-gestion-modules',
  standalone: true,
  imports: [CommonModule, FormsModule, CdkDrag, CdkDragHandle, CdkDropList],
  templateUrl: './gestion-modules.component.html',
  styleUrl: './gestion-modules.component.scss',
})
export class GestionModulesComponent {
  @Input() modules: ModuleCours[] = [];
  @Input() sourceModules: ModuleCours[] = [];
  @Input() structureSuffisante = false;
  @Output() modulesChange = new EventEmitter<ModuleCours[]>();
  @Output() moduleSelectionne = new EventEmitter<string>();
  @Output() enregistrerCours = new EventEmitter<void>();
  readonly elementsFermes = new Set<string>();
  editionCode = '';
  titreEnEdition = '';
  erreurValidation = '';

  constructor(private readonly arborescenceService: ArborescenceService) {}

  autoriserDepot = (drag: CdkDrag<ElementGlissable>, drop: CdkDropList<DepotCible>): boolean => {
    return Boolean(drag.data?.code && drop.data);
  };

  refuserDepot = (): boolean => false;

  validerStructure(): void {
    if (!this.structureSuffisante) return;
    this.erreurValidation = '';
    this.enregistrerCours.emit();
  }

  ajouterModule(): void {
    this.modulesChange.emit(
      this.arborescenceService.ajouterModule(this.modules, this.modules.length + 1),
    );
  }

  estOuvert(code: string): boolean {
    return !this.elementsFermes.has(code);
  }

  basculerOuverture(code: string, event?: Event): void {
    event?.stopPropagation();
    if (this.elementsFermes.has(code)) {
      this.elementsFermes.delete(code);
    } else {
      this.elementsFermes.add(code);
    }
  }

  commencerEdition(code: string, titre: string, event?: Event): void {
    event?.stopPropagation();
    this.editionCode = code;
    this.titreEnEdition = titre;
  }

  annulerEdition(): void {
    this.editionCode = '';
    this.titreEnEdition = '';
  }

  enregistrerEdition(event?: Event): void {
    event?.stopPropagation();
    const titre = this.titreEnEdition.trim();
    if (!this.editionCode || !titre) {
      this.annulerEdition();
      return;
    }

    const modules = this.modules.map((module) => ({
      ...module,
      titre: module.code === this.editionCode ? titre : module.titre,
      lecons: this.renommerLecon(module.lecons, this.editionCode, titre),
    }));
    this.modulesChange.emit(modules);
    this.annulerEdition();
  }

  supprimerElement(code: string, event?: Event): void {
    event?.stopPropagation();
    const modules = this.modules
      .filter((module) => module.code !== code)
      .map((module) => ({
        ...module,
        lecons: this.supprimerLecon(module.lecons, code),
      }));
    this.modulesChange.emit(modules);
    this.elementsFermes.delete(code);
    if (this.editionCode === code) {
      this.annulerEdition();
    }
  }

  deposer(
    event: CdkDragDrop<DepotCible>,
    cible: DepotCible,
  ): void {
    const element = event.item.data;
    const cibleEffective = this.cibleSousChapitreAuPoint(event) ?? cible;
    const conteneurInterne = event.previousContainer.id.startsWith('gestion-');
    const depuisArborescence =
      event.previousContainer.id === 'arborescence-source' ||
      (!conteneurInterne && this.arborescenceService.contientElement(this.sourceModules, element.code));
    const index = cibleEffective.kind === 'modules' ? this.modules.length : event.currentIndex;
    const resultat = depuisArborescence
      ? this.arborescenceService.copierElement(
          this.modules,
          this.sourceModules,
          element.code,
          element.type,
          cibleEffective,
          index,
        )
      : this.arborescenceService.deplacerElement(
          this.modules,
          element.code,
          event.previousContainer.data as DepotSource,
          cibleEffective,
          event.previousIndex,
          index,
        );

    if (resultat) {
      this.modulesChange.emit(resultat);
    }
  }

  private cibleSousChapitreAuPoint(event: CdkDragDrop<DepotCible>): DepotCible | null {
    if (typeof document === 'undefined') {
      return null;
    }

    const element = document
      .elementFromPoint(event.dropPoint.x, event.dropPoint.y)
      ?.closest<HTMLElement>('[data-cible-sous-chapitre]');
    const parentCode = element?.dataset['cibleSousChapitre'];
    return parentCode ? { kind: 'lecons', parentCode } : null;
  }

  cibleModules(): DepotCible {
    return { kind: 'modules' };
  }

  cibleLecons(parentCode: string): DepotCible {
    return { kind: 'lecons', parentCode };
  }

  sourceModule(): DepotSource {
    return { kind: 'modules' };
  }

  sourceLecons(parentCode: string): DepotSource {
    return { kind: 'lecons', parentCode };
  }

  listesConnectees(): string[] {
    return [
      'arborescence-source',
      'gestion-modules-root',
      ...this.modules.flatMap((module) => [
        `gestion-module-${module.code}`,
        `gestion-module-${module.code}-chapitres`,
        ...module.lecons.flatMap((lecon) => [
          `gestion-lecon-${lecon.code}`,
          ...(lecon.sousChapitres ?? []).map((sousChapitre) => `gestion-lecon-${sousChapitre.code}`),
        ]),
      ]),
    ];
  }

  elementModule(module: ModuleCours): ElementGlissable {
    return { type: 'module', code: module.code };
  }

  elementLecon(lecon: LeconCours): ElementGlissable {
    return { type: 'lecon', code: lecon.code };
  }

  private renommerLecon(lecons: LeconCours[], code: string, titre: string): LeconCours[] {
    return lecons.map((lecon) => ({
      ...lecon,
      titre: lecon.code === code ? titre : lecon.titre,
      sousChapitres: this.renommerLecon(lecon.sousChapitres ?? [], code, titre),
    }));
  }

  private supprimerLecon(lecons: LeconCours[], code: string): LeconCours[] {
    return lecons
      .filter((lecon) => lecon.code !== code)
      .map((lecon) => ({
        ...lecon,
        sousChapitres: this.supprimerLecon(lecon.sousChapitres ?? [], code),
      }));
  }
}
