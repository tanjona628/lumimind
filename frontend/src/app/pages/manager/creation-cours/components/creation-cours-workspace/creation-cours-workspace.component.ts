import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { SafeResourceUrl } from '@angular/platform-browser';
import { ClassificationCoursComponent } from '../classification-cours/classification-cours.component';
import {
  ArborescenceComponent,
  ChangementArborescence,
} from '../arborescence/arborescence.component';
import { EditeurComponent } from '../editeur/editeur.component';
import { EditeurModulesPdfComponent } from '../editeur-modules-pdf/editeur-modules-pdf.component';
import { GestionModulesComponent } from '../gestion-modules/gestion-modules.component';
import {
  ParcoursDocumentCoursComponent,
  VueParcoursDocument,
} from '../parcours-document-cours/parcours-document-cours.component';
import { ConfirmationDialogComponent } from '../../../../../shared/confirmation-dialog.component';
import {
  LeconCours,
  ModuleCours,
  RognagePdfValide,
  leconsTerminales,
  structureContientModuleEtChapitre,
} from '../../creation-cours.models';
import { ArborescenceService } from '../../services/structure/arborescence.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';

export type VueWorkspaceCours =
  'source' | 'pdf' | 'pptx' | 'xlsx' | 'rognage' | 'docx' | 'editeur' | 'ia';

@Component({
  selector: 'app-creation-cours-workspace',
  standalone: true,
  imports: [
    CdkDropListGroup,
    ArborescenceComponent,
    EditeurComponent,
    EditeurModulesPdfComponent,
    GestionModulesComponent,
    ClassificationCoursComponent,
    ParcoursDocumentCoursComponent,
    ConfirmationDialogComponent,
  ],
  templateUrl: './creation-cours-workspace.component.html',
  styleUrl: './creation-cours-workspace.component.css',
})
export class CreationCoursWorkspaceComponent implements OnChanges {
  @Input() courseId: string | null = null;
  @Input() coursEnregistreId: string | null = null;
  @Input() titre = '';
  @Input() erreurSauvegarde = '';
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() processusEstProduction = false;
  @Input() processusEstAdministration = false;
  @Input() processus = '';
  @Input() ligneProduction = '';
  @Input() plan = '';
  @Input() fonction = '';
  @Input() modules: ModuleCours[] = [];
  @Input() modulesGestion: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() documentSelection: File | null = null;
  @Input() documentPourApercu: File | null = null;
  @Input() documentSelectionPeutExtraire = false;
  @Input() modeLienGed = false;
  @Input() peutRemplacerArborescence = true;
  @Input() pdfUrl = '';
  @Input() pdfUrlSecurisee: SafeResourceUrl | null = null;
  @Input() pdfApercuGed: File | null = null;
  @Input() contenuPptxGed: ArrayBuffer | null = null;
  @Input() pdfNavigationVersion = 0;
  @Input() pdfErreur = '';
  @Input() pdfPeutOuvrir = false;
  @Input() fichierSourceExtrait: File | null = null;
  @Input() chargementExtrait = false;
  @Input() sauvegardeEnCours = false;
  @Input() messageExtractionPdf = '';
  @Input() modeEditionModulesPdf = false;
  @Input() modeEditionDocx = false;
  @Input() peutRognerPdf = false;
  @Input() peutImporterContenusDocx = false;
  @Input() versionOuvertureEditeur = 0;
  @Input() afficherApercuVersion = 0;
  @Input() elementRognageSelectionne: { code: string; titre: string } | null = null;
  @Input() rognagesSelectionnes: RognagePdfValide[] = [];
  @Input() toutesLesRognages: RognagePdfValide[] = [];
  @Input() ciblesRognage: { code: string; titre: string; idSource?: string }[] = [];
  @Input() plagesSourceFigees = false;
  @Input() modeInitial: VueWorkspaceCours = 'source';
  confirmationMigrationTableOuverte = false;

  get structureSuffisante(): boolean {
    const structure = this.documentSourceOffice
      ? this.modulesGestion.length
        ? this.modulesGestion
        : this.modules
      : this.modulesGestion;
    return structureContientModuleEtChapitre(structure);
  }

  get documentSourceOffice(): boolean {
    const fichier = this.documentSelection ?? this.documentPourApercu;
    const source = fichier?.name ?? this.pdfUrl;
    return /\.(pptx|xlsx)(?:$|[?#])/i.test(source);
  }

  get afficherGestionModules(): boolean {
    return (
      !this.modeEditionModulesPdf &&
      !this.modeEditionDocx &&
      !(this.modeLienGed && !this.structureSuffisante) &&
      this.vue !== 'rognage' &&
      this.vue !== 'docx' &&
      this.vue !== 'pptx' &&
      this.vue !== 'xlsx' &&
      !this.documentSourceOffice
    );
  }

  get modulesArborescence(): ModuleCours[] {
    return this.vue === 'rognage' ||
      this.vue === 'docx' ||
      this.modeEditionDocx ||
      this.modeEditionModulesPdf
      ? this.modulesGestion
      : this.modules;
  }

  get titreArborescence(): string {
    return this.vue === 'rognage' ||
      this.vue === 'docx' ||
      this.modeEditionDocx ||
      this.modeEditionModulesPdf
      ? 'Source retenue'
      : 'Table des matières';
  }

  @Output() modulesChange = new EventEmitter<ChangementArborescence>();
  @Output() modulesGestionChange = new EventEmitter<ModuleCours[]>();
  @Output() ligneChange = new EventEmitter<string>();
  @Output() planChange = new EventEmitter<string>();
  @Output() fonctionChange = new EventEmitter<string>();
  @Output() selectionCodeChange = new EventEmitter<string>();
  @Output() documentSelectionne = new EventEmitter<File>();
  @Output() documentApercuChange = new EventEmitter<File | null>();
  @Output() planImporte = new EventEmitter<ModuleCours[]>();
  @Output() pdfUrlChange = new EventEmitter<string>();
  @Output() pdfDemandee = new EventEmitter<{ page?: number; mode: 'pages' | 'document' }>();
  @Output() pdfApercuGedDemande = new EventEmitter<File>();
  @Output() pptxApercuGedDemande = new EventEmitter<ArrayBuffer>();
  @Output() rognageValide = new EventEmitter<RognagePdfValide>();
  @Output() pageEntiereDeposee = new EventEmitter<{
    cibleCode: string;
    page: number;
    contenuHtml?: string;
  }>();
  @Output() plagePagesChange = new EventEmitter<{
    cibleCode: string;
    idSource?: string;
    pageDebut: number;
    pageFin: number;
  }>();
  @Output() plagesSourceCalculees = new EventEmitter<ModuleCours[]>();
  @Output() rognageSupprime = new EventEmitter<string>();
  @Output() ordreRognagesChange = new EventEmitter<string[]>();
  @Output() finaliserRognages = new EventEmitter<void>();
  @Output() sauvegardeDemandee = new EventEmitter<void>();
  @Output() structureValidee = new EventEmitter<void>();
  @Output() preparerRognage = new EventEmitter<void>();
  @Output() contenuChange = new EventEmitter<string>();
  @Output() modulesPdfChange = new EventEmitter<{
    modules: ModuleCours[];
    modulesGestion: ModuleCours[];
  }>();
  @Output() leconApercueSelectionnee = new EventEmitter<string>();
  @Output() retourImportDocument = new EventEmitter<void>();

  vue: VueWorkspaceCours = 'source';
  largeurArborescence = 300;
  pageNavigationDemandee: { code: string; page: number; version: number } | null = null;
  private redimensionnementActif = false;
  private positionInitiale = 0;
  private largeurInitiale = 300;
  private versionNavigationPage = 0;
  private intentionRognage = false;
  codeCibleNavigationPdf = '';

  @ViewChild(EditeurComponent) private editeurCours?: EditeurComponent;
  @ViewChild(EditeurModulesPdfComponent) private editeurModulesPdf?: EditeurModulesPdfComponent;

  constructor(
    private readonly arborescence: ArborescenceService,
    private readonly helpers: CreationCoursHelpersService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['modeInitial']) this.vue = this.modeInitial;
    if (changes['versionOuvertureEditeur'] && !changes['versionOuvertureEditeur'].firstChange) {
      this.vue = 'editeur';
    }
    if (changes['modeEditionDocx'] && this.modeEditionDocx) this.vue = 'editeur';
    if (changes['modeEditionModulesPdf'] && this.modeEditionModulesPdf) this.vue = 'editeur';
    if (changes['afficherApercuVersion'] && !this.modeEditionModulesPdf) {
      this.editeurCours?.afficherApercu();
    }
    if (changes['fichierSourceExtrait'] && this.fichierSourceExtrait && this.intentionRognage) {
      this.intentionRognage = false;
      this.vue = 'rognage';
    }
    if (
      (this.vue === 'rognage' || this.vue === 'docx') &&
      (changes['modulesGestion'] || changes['selectionCode'] || changes['modeInitial'])
    ) {
      this.assurerCibleNavigationPdfValide();
    }
  }

  get vueParcoursDocument(): VueParcoursDocument {
    if (this.vue === 'rognage') return 'rognage';
    if (this.vue === 'docx') return 'docx';
    if (this.vue === 'pdf') return 'pdf';
    if (this.vue === 'pptx') return 'pptx';
    if (this.vue === 'xlsx') return 'xlsx';
    return 'source';
  }

  get leconSelectionnee(): LeconCours | undefined {
    const modules = this.modeEditionDocx ? this.modulesGestion : this.modules;
    const lecons = modules.flatMap((module) => module.lecons);
    const selection = this.arborescence
      .aplatirLecons(lecons)
      .find((lecon) => lecon.code === this.selectionCode);
    return selection ? leconsTerminales([selection])[0] : undefined;
  }

  get documentSelectionEstDocx(): boolean {
    return this.documentSelection?.name.toLowerCase().endsWith('.docx') === true;
  }

  get titreLecon(): string {
    return this.vue !== 'pdf' && this.vue !== 'rognage'
      ? (this.leconSelectionnee?.titre ?? '')
      : '';
  }

  get contientRognages(): boolean {
    const leconAvecRognage = (lecons: LeconCours[]): boolean =>
      lecons.some(
        (lecon) =>
          lecon.contenu.includes('data-rognage="true"') ||
          leconAvecRognage(lecon.sousChapitres ?? []),
      );
    return this.modulesGestion.some(
      (module) =>
        module.contenu?.includes('data-rognage="true"') || leconAvecRognage(module.lecons),
    );
  }

  get documentEstPdf(): boolean {
    return (
      this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
      this.documentSelection?.name.toLowerCase().endsWith('.pdf') === true
    );
  }

  commencerRedimensionnement(event: PointerEvent): void {
    if (window.innerWidth < 1024) return;
    event.preventDefault();
    this.redimensionnementActif = true;
    this.positionInitiale = event.clientX;
    this.largeurInitiale = this.largeurArborescence;
  }

  redimensionnerAuClavier(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    this.largeurArborescence = this.limiterLargeur(
      this.largeurArborescence + (event.key === 'ArrowRight' ? 16 : -16),
    );
  }

  @HostListener('document:pointermove', ['$event'])
  suivreRedimensionnement(event: PointerEvent): void {
    if (!this.redimensionnementActif) return;
    this.largeurArborescence = this.limiterLargeur(
      this.largeurInitiale + event.clientX - this.positionInitiale,
    );
  }

  @HostListener('document:pointerup')
  terminerRedimensionnement(): void {
    this.redimensionnementActif = false;
  }

  private limiterLargeur(largeur: number): number {
    return Math.min(560, Math.max(220, largeur));
  }

  recevoirChangementArborescence(changement: ChangementArborescence): void {
    if (this.vue === 'rognage' || this.modeEditionModulesPdf) {
      this.modulesGestionChange.emit(changement.modules);
    } else {
      this.modulesChange.emit(changement);
    }
    if (changement.selectionCode !== undefined) {
      this.selectionCodeChange.emit(changement.selectionCode);
    }
    if (changement.ouvrirEditeur && this.vue !== 'rognage') this.ouvrirEditeur();
  }

  recevoirDocument(file: File | null): void {
    this.documentApercuChange.emit(file);
  }

  selectionnerDocument(file: File | null): void {
    if (!file) return;
    this.vue = 'source';
    this.documentSelectionne.emit(file);
  }

  recevoirUrlPdf(url: string): void {
    this.pdfUrlChange.emit(url);
  }

  ouvrirPdf(page?: number, mode: 'pages' | 'document' = 'document'): void {
    this.vue = 'pdf';
    this.pdfDemandee.emit({ page, mode });
  }

  afficherPdfSource(): void {
    this.ouvrirPdf(undefined, 'document');
  }

  afficherApercuPdfGed(fichier: File): void {
    this.vue = 'pdf';
    this.pdfApercuGedDemande.emit(fichier);
    this.changeDetectorRef.markForCheck();
  }

  afficherApercuPptxGed(contenu: ArrayBuffer): void {
    this.vue = 'pptx';
    this.pptxApercuGedDemande.emit(contenu);
    this.changeDetectorRef.markForCheck();
  }

  afficherApercuDocxGed(): void {
    this.vue = 'docx';
    this.changeDetectorRef.markForCheck();
  }

  afficherApercuXlsxGed(fichier: File): void {
    this.vue = 'xlsx';
    this.documentApercuChange.emit(fichier);
    this.changeDetectorRef.markForCheck();
  }

  ouvrirEditeur(): void {
    this.vue = 'editeur';
  }

  retournerAuRognage(): void {
    if (!this.peutRognerPdf) return;
    this.intentionRognage = true;
    this.vue = 'rognage';
    if (!this.fichierSourceExtrait) this.preparerRognage.emit();
    this.changeDetectorRef.markForCheck();
  }

  retournerAImportDocument(): void {
    this.vue = 'source';
    this.retourImportDocument.emit();
  }

  selectionnerPlan(modules: ModuleCours[]): void {
    this.planImporte.emit(modules);
    this.vue = 'source';
    this.changeDetectorRef.markForCheck();
  }

  demanderMigrationTableDesMatieres(): void {
    if (!this.modulesTableDesMatieres.length) return;
    if (this.modulesGestion.length) {
      this.confirmationMigrationTableOuverte = true;
      return;
    }
    this.migrerTableDesMatieres();
  }

  confirmerMigrationTableDesMatieres(): void {
    this.confirmationMigrationTableOuverte = false;
    this.migrerTableDesMatieres();
  }

  annulerMigrationTableDesMatieres(): void {
    this.confirmationMigrationTableOuverte = false;
  }

  private migrerTableDesMatieres(): void {
    const modules = this.modulesTableDesMatieres.map((module) => ({
      ...module,
      lecons: module.lecons.map((lecon) => this.helpers.copierLecon(lecon)),
    }));
    this.modulesGestionChange.emit(modules);
    this.selectionCodeChange.emit(this.arborescence.premiereLecon(modules));
    this.changeDetectorRef.markForCheck();
  }

  selectionnerLecon(code: string): void {
    if (this.vue === 'docx') return;
    if (this.vue === 'rognage') {
      this.pageNavigationDemandee = null;
      this.selectionCodeChange.emit(code);
      this.changeDetectorRef.markForCheck();
      return;
    }
    const modulesSelectionnes =
      this.modeEditionModulesPdf || this.modeEditionDocx ? this.modulesGestion : this.modules;
    code = this.codeLeconTerminale(code, modulesSelectionnes);
    if (this.modeEditionDocx) {
      this.selectionCodeChange.emit(code);
      this.vue = 'editeur';
      return;
    }
    if (this.modeEditionModulesPdf) {
      if (this.contientRognages || this.leconContientDuTexte(code)) {
        this.selectionCodeChange.emit(code);
        return;
      }
      const module = this.modulesGestion.find(
        (item) => code === item.code || code.startsWith(`${item.code}.`),
      );
      if (module) this.selectionCodeChange.emit(module.code);
      return;
    }

    this.selectionCodeChange.emit(code);
    this.ouvrirEditeur();
  }

  selectionnerCibleRedirection(code: string): void {
    if (!this.ciblesRognage.some((cible) => cible.code === code)) return;
    this.codeCibleNavigationPdf = code;
    this.changeDetectorRef.markForCheck();
  }

  private leconContientDuTexte(code: string): boolean {
    return this.arborescence
      .aplatirLecons(this.modulesGestion.flatMap((module) => module.lecons))
      .some((lecon) => lecon.code === code && !!lecon.contenu.trim());
  }

  retournerStructure(): void {
    this.vue = 'source';
  }

  selectionnerPageRognage(selection: { code: string; page: number }): void {
    this.pageNavigationDemandee = {
      ...selection,
      version: ++this.versionNavigationPage,
    };
    this.changeDetectorRef.markForCheck();
  }

  recevoirPageEntiereDeposee(selection: {
    cibleCode: string;
    page: number;
    contenuHtml?: string;
  }): void {
    this.pageEntiereDeposee.emit(selection);
  }

  private assurerCibleNavigationPdfValide(): void {
    const cibles = this.ciblesRognage;
    if (!cibles.length) {
      this.codeCibleNavigationPdf = '';
      return;
    }
    if (!cibles.some((cible) => cible.code === this.codeCibleNavigationPdf)) {
      this.codeCibleNavigationPdf = cibles.some((cible) => cible.code === this.selectionCode)
        ? this.selectionCode
        : cibles[0].code;
    }
  }

  private codeLeconTerminale(code: string, modules: ModuleCours[]): string {
    const lecon = this.arborescence
      .aplatirLecons(modules.flatMap((module) => module.lecons))
      .find((item) => item.code === code);
    if (!lecon) return code;
    const terminales = leconsTerminales([lecon]);
    return terminales.find((item) => item.contenu.trim())?.code ?? terminales[0]?.code ?? code;
  }

  selectionnerModuleStructure(moduleCode: string): void {
    this.selectionCodeChange.emit(moduleCode);
    if (this.modeEditionModulesPdf || this.vue === 'rognage') return;
    this.vue = 'editeur';
    this.changeDetectorRef.markForCheck();
  }

  selectionnerLeconDepuisApercu(code: string): void {
    this.selectionCodeChange.emit(code);
    this.leconApercueSelectionnee.emit(code);
  }

  enregistrerDepuisStructure(): void {
    if (!this.structureSuffisante && !(this.modeLienGed && this.pdfUrl.trim())) return;
    this.structureValidee.emit();
    if (this.peutRognerPdf) {
      this.intentionRognage = true;
      this.vue = 'rognage';
      this.assurerCibleNavigationPdfValide();
      this.preparerRognage.emit();
      return;
    }
    if (this.peutImporterContenusDocx) {
      this.vue = 'docx';
      this.assurerCibleNavigationPdfValide();
      this.changeDetectorRef.markForCheck();
      return;
    }
    this.sauvegardeDemandee.emit();
  }

  finaliserRognagesPdf(): void {
    this.finaliserRognages.emit();
  }

  modulesPdfModifies(changement: { modules: ModuleCours[]; modulesGestion: ModuleCours[] }): void {
    this.modulesPdfChange.emit(changement);
  }

  modifierContenu(contenu: string): void {
    this.contenuChange.emit(contenu);
  }

  sauvegarder(): void {
    if (this.modeEditionModulesPdf) {
      this.editeurModulesPdf?.emettreContenu();
    } else {
      this.editeurCours?.emettreContenu();
    }
    this.sauvegardeDemandee.emit();
  }
}
