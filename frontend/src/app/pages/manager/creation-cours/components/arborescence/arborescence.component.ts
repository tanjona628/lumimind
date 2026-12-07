import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { ArborescenceService, ElementTitre } from '../../services/structure/arborescence.service';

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
  @Input() nombreModules: number | null = null;
  @Input() autoriserAjoutModule = false;
  @Input() modulesDocuments = false;
  @Input() selectionAutorisee = true;
  @Input() afficherPages = false;
  @Input() afficherActionMigrationTable = false;
  @Input() pageNavigationDemandee: { code: string; page: number; version: number } | null = null;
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
  @Output() groupeDocumentSelectionne = new EventEmitter<string>();
  @Output() pageSelectionnee = new EventEmitter<{ code: string; page: number }>();
  @Output() pageEntiereDeposee = new EventEmitter<{ cibleCode: string; page: number }>();
  @Output() migrationTableDemandee = new EventEmitter<void>();
  @Output() modulesChange = new EventEmitter<ChangementArborescence>();
  modulesOuverts = new Set<string>();
  private codesConnus = new Set<string>();
  pagesOuvertes = new Set<string>();
  pageEnGlisser: number | null = null;
  elementDepotSurvole = '';
  elementEnEdition: { type: 'module' | 'lecon'; code: string } | null = null;
  titreEnEdition = '';

  constructor(private readonly arborescenceService: ArborescenceService) {}

  ngOnChanges(): void {
    const codesActuels = new Set<string>();
    for (const module of this.modules) {
      codesActuels.add(module.code);
      this.ajouterCodesLecons(module.lecons, codesActuels);
    }
    for (const code of this.codesConnus) {
      if (!codesActuels.has(code)) this.modulesOuverts.delete(code);
    }
    for (const module of this.modules) {
      if (!this.codesConnus.has(module.code)) this.modulesOuverts.add(module.code);
    }
    this.codesConnus = codesActuels;
    if (this.afficherPages && this.selectionCode) {
      const segments = this.selectionCode.split('.');
      for (let index = 1; index < segments.length; index++) {
        this.modulesOuverts.add(segments.slice(0, index).join('.'));
      }
      this.pagesOuvertes.add(this.selectionCode);
    }
  }

  private ajouterCodesLecons(lecons: LeconCours[], codes: Set<string>): void {
    for (const lecon of lecons) {
      codes.add(lecon.code);
      this.ajouterCodesLecons(lecon.sousChapitres ?? [], codes);
    }
  }

  selectionnerModuleOuDocument(code: string): void {
    if (!this.selectionAutorisee) return;
    if (this.modulesDocuments) {
      this.groupeDocumentSelectionne.emit(code);
      return;
    }
    this.leconSelectionnee.emit(code);
  }

  selectionnerLecon(code: string): void {
    if (this.selectionAutorisee) this.leconSelectionnee.emit(code);
  }

  ajouterModule(): void {
    if (this.lectureSeule || !this.autoriserAjoutModule) return;
    const modules = this.arborescenceService.ajouterModule(
      this.modules,
      this.modules.length + 1,
      'Module',
    );
    const module = modules[modules.length - 1];
    this.modulesOuverts.add(module.code);
    this.emettreChangement(modules, module.code);
  }

  toggleModule(code: string): void {
    if (this.modulesOuverts.has(code)) this.modulesOuverts.delete(code);
    else this.modulesOuverts.add(code);
  }

  togglePages(code: string, event: Event): void {
    event.stopPropagation();
    if (this.pagesOuvertes.has(code)) this.pagesOuvertes.delete(code);
    else this.pagesOuvertes.add(code);
  }

  pagesPourPlage(pageDebut?: number, pageFin?: number): number[] {
    if (!this.afficherPages || pageDebut === undefined || pageDebut < 1) return [];
    const dernierePage = Math.max(pageDebut, pageFin ?? pageDebut);
    return Array.from({ length: dernierePage - pageDebut + 1 }, (_, index) => pageDebut + index);
  }

  peutListerPagesModule(module: ModuleCours): boolean {
    return this.afficherPages && module.lecons.length === 0 && module.pagePdf !== undefined;
  }

  peutListerPagesLecon(lecon: LeconCours): boolean {
    return this.afficherPages && !lecon.sousChapitres?.length && lecon.pagePdf !== undefined;
  }

  selectionnerPage(code: string, page: number): void {
    this.pageSelectionnee.emit({ code, page });
  }

  commencerGlisserPage(event: DragEvent, page: number): void {
    this.pageEnGlisser = page;
    this.elementDepotSurvole = '';
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData('text/plain', String(page));
      event.dataTransfer.setData('application/x-lumimind-page', String(page));
    }
  }

  autoriserDepotPage(event: DragEvent, cibleCode: string): void {
    if (this.pageEnGlisser === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.elementDepotSurvole = cibleCode;
  }

  deposerPageEntiere(event: DragEvent, cibleCode: string): void {
    if (this.pageEnGlisser === null) return;
    event.preventDefault();
    event.stopPropagation();
    this.pageEntiereDeposee.emit({ cibleCode, page: this.pageEnGlisser });
    this.pageEnGlisser = null;
    this.elementDepotSurvole = '';
  }

  terminerGlisserPage(): void {
    this.pageEnGlisser = null;
    this.elementDepotSurvole = '';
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
