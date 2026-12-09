import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
} from '@angular/cdk/drag-drop';

import { LeconCours, ModuleCours, RognagePdfValide } from '../../creation-cours.models';
import { ArborescenceService, DepotCible, DepotSource } from '../../services/structure/arborescence.service';

interface ElementGlissable {
  type: 'module' | 'lecon';
  code: string;
}

const TYPE_TRANSFERT_PAGE_PDF = 'application/x-lumimind-page';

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
  @Input() toutesLesRognages: RognagePdfValide[] = [];
  @Input() structureSuffisante = false;
  @Output() modulesChange = new EventEmitter<ModuleCours[]>();
  @Output() moduleSelectionne = new EventEmitter<string>();
  @Output() enregistrerCours = new EventEmitter<void>();
  @Output() pageEntiereDeposee = new EventEmitter<{ cibleCode: string; page: number }>();
  @Output() rognageSupprime = new EventEmitter<string>();
  readonly elementsFermes = new Set<string>();
  editionCode = '';
  titreEnEdition = '';
  erreurValidation = '';
  ciblePageSurvolee = '';

  constructor(private readonly arborescenceService: ArborescenceService) {}

  autoriserDepotPage(event: DragEvent, cibleCode: string): void {
    if (!Array.from(event.dataTransfer?.types ?? []).includes(TYPE_TRANSFERT_PAGE_PDF)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.ciblePageSurvolee = cibleCode;
  }

  terminerSurvolDepotPage(event: DragEvent, cibleCode: string): void {
    const zone = event.currentTarget as HTMLElement;
    if (!zone.contains(event.relatedTarget as Node | null) && this.ciblePageSurvolee === cibleCode) {
      this.ciblePageSurvolee = '';
    }
  }

  deposerPagePdf(event: DragEvent, cibleCode: string): void {
    const transfert = event.dataTransfer;
    if (!Array.from(transfert?.types ?? []).includes(TYPE_TRANSFERT_PAGE_PDF)) return;

    event.preventDefault();
    event.stopPropagation();
    this.ciblePageSurvolee = '';
    const page = Number(transfert?.getData(TYPE_TRANSFERT_PAGE_PDF));
    if (!Number.isSafeInteger(page) || page < 1) {
      this.erreurValidation = 'Impossible de récupérer le numéro de la page déposée.';
      return;
    }

    this.erreurValidation = '';
    this.pageEntiereDeposee.emit({ cibleCode, page });
  }

  rognagesPourModule(module: ModuleCours): RognagePdfValide[] {
    return this.toutesLesRognages
      .filter(
        (rognage) =>
          rognage.cibleCode === module.code || rognage.cibleCode.startsWith(`${module.code}.`),
      )
      .sort((premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0));
  }

  libelleRognage(rognage: RognagePdfValide): string {
    switch (rognage.type) {
      case 'page':
        return 'Page entière';
      case 'image':
        return 'Image';
      case 'tableau':
        return 'Tableau';
      default:
        return 'Rognage';
    }
  }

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
      this.arborescenceService.ajouterModule(
        this.modules,
        this.modules.length + 1,
        'Consignes',
      ),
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
