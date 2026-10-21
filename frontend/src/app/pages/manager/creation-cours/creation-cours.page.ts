import { ChangeDetectorRef, Component, HostListener, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Course, CourseMetadata } from '../../../core/models/cours.model';
import { PlpfSelectComponent } from '../components/plpf-select/plpf-select.component';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { GestionModulesComponent } from './components/gestion-modules/gestion-modules.component';
import { ApercuPagesModule, LeconCours, ModuleCours } from './creation-cours.models';
import { ArborescenceService } from './services/arborescence.service';
import { CoursSavingService } from './services/cours-saving.service';
import { CreationCoursHelpersService } from './services/creation-cours-helpers.service';
import { CreationCoursImportService } from './services/creation-cours-import.service';
import { CreationCoursPersistenceService } from './services/creation-cours-persistence.service';
import { CreationCoursSelectionService } from './services/creation-cours-selection.service';
import { CreationProgressComponent } from '../components/creation-progress/creation-progress.component';
import { ApercuPagesModuleComponent } from './components/apercu-pages-module/apercu-pages-module.component';
import { firstValueFrom } from 'rxjs';
import {
  ApiService,
  CourseCreate,
  ParametrageOption,
} from '../../../services/api/api.services';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [
    FormsModule,
    CdkDropListGroup,
    ArborescenceComponent,
    EditeurComponent,
    GestionModulesComponent,
    PlpfSelectComponent,
    CreationProgressComponent,
    ApercuPagesModuleComponent,
  ],
  templateUrl: './creation-cours.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
        min-width: 0;
      }

      .course-layout {
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
      }

      .resize-handle {
        display: none;
      }

      @media (min-width: 1024px) {
        .course-layout {
          grid-template-columns: minmax(220px, var(--arborescence-width, 300px)) 8px minmax(0, 1fr) minmax(420px, 480px);
        }

        .course-layout.module-pdf-editor {
          grid-template-columns: minmax(220px, var(--arborescence-width, 300px)) 8px minmax(0, 1fr);
        }

        .resize-handle {
          display: flex;
          align-items: stretch;
          justify-content: center;
          width: 8px;
          padding: 0;
          border: 0;
          border-radius: 0;
          background: transparent;
          cursor: col-resize;
          touch-action: none;
        }

        .resize-handle span {
          width: 2px;
          background: #dfe9e1;
        }

        .resize-handle:hover span,
        .resize-handle:focus-visible span {
          background: #2e6d4d;
        }
      }
    `,
  ],
})
export class CreationCoursPage implements OnInit, OnDestroy {
  @ViewChild(EditeurComponent) private editeurCours?: EditeurComponent;
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() assignationIdsInitial: string[] = [];
  @Input() assignationGroupIdsInitial: string[] = [];
  @Input() assignerTousUtilisateursInitial = false;
  @Input() assignationExclueIdsInitial: string[] = [];
  @Input() metadonnees: CourseMetadata | null = null;
  @Input() courseId: string | null = null;
  titre = '';
  description = '';
  objectifs = '';
  publicCible = '';
  modeCreation: CourseMetadata['modeCreation'] = 'manuelle';
  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa = 'Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.';
  selectionCode = '';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
  private pdfLocalEnregistre = false;
  private docxLocalEnregistre = false;
  documentApercu: File | null = null;
  planPdfExtrait: ModuleCours[] | null = null;
  modeExtractionDocx: 'headings' | 'pages' | null = null;
  nombrePagesDocx = 0;
  chargementPlanPdf = false;
  erreurPlanPdf = '';
  pdfUrl = '';
  pdfOuvert = false;
  pdfUrlSecurisee: SafeResourceUrl | null = null;
  private pdfObjectUrl: string | null = null;
  pdfNavigationVersion = 0;
  erreurPdf = '';
  apercuPagesModule: ApercuPagesModule | null = null;
  chargementApercuPagesModule = false;
  erreurApercuPagesModule = '';
  modeApercuPdf: 'pages' | 'document' = 'pages';
  modeEditionModulesPdf = false;
  contenuModuleEditeur = '';
  private readonly apercusPagesModules = new Map<string, ApercuPagesModule>();
  private requeteApercuModule = 0;
  private moduleEditeurEnCours: string | null = null;
  private readonly urlsTemporairesImages = new Map<string, string>();
  private readonly objectUrlsImages = new Set<string>();
  editorOuvert = false;
  iaOuvert = false;
  processus = '';
  ligneProduction = '';
  plan = '';
  fonction = '';
  processusOptions: ParametrageOption[] = [];
  lignesProduction: ParametrageOption[] = [];
  plans: ParametrageOption[] = [];
  fonctions: ParametrageOption[] = [];
  assignationIds: string[] = [];
  assignationGroupIds: string[] = [];
  assignerTousUtilisateurs = false;
  assignationExclueIds: string[] = [];
  chargementPlpf: 'processus' | 'ligne' | 'plan' | 'fonction' | null = null;
  sauvegardeEnCours = false;
  coursEnregistreId: string | null = null;
  erreurSauvegarde = '';
  arborescenceValidee = false;
  largeurArborescence = 300;
  private redimensionnementActif = false;
  private positionInitiale = 0;
  private largeurInitiale = 300;

  ngOnDestroy(): void {
    for (const url of this.objectUrlsImages) {
      URL.revokeObjectURL(url);
    }
    if (this.pdfObjectUrl) {
      URL.revokeObjectURL(this.pdfObjectUrl);
    }
  }

  constructor(
    private readonly api: ApiService,
    private readonly arborescenceService: ArborescenceService,
    private readonly coursSavingService: CoursSavingService,
    private readonly creationCoursHelpers: CreationCoursHelpersService,
    private readonly creationCoursImportService: CreationCoursImportService,
    private readonly creationCoursPersistenceService: CreationCoursPersistenceService,
    private readonly creationCoursSelectionService: CreationCoursSelectionService,
    private readonly sanitizer: DomSanitizer,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {
    this.chargementPlpf = 'processus';
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      complete: () => (this.chargementPlpf = null),
    });
  }

  commencerRedimensionnement(event: PointerEvent): void {
    if (window.innerWidth < 1024) {
      return;
    }
    event.preventDefault();
    this.redimensionnementActif = true;
    this.positionInitiale = event.clientX;
    this.largeurInitiale = this.largeurArborescence;
  }

  redimensionnerAuClavier(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    this.largeurArborescence = Math.min(
      560,
      Math.max(220, this.largeurArborescence + (event.key === 'ArrowRight' ? 16 : -16)),
    );
  }

  @HostListener('document:pointermove', ['$event'])
  suivreRedimensionnement(event: PointerEvent): void {
    if (!this.redimensionnementActif) {
      return;
    }
    this.largeurArborescence = Math.min(
      560,
      Math.max(220, this.largeurInitiale + event.clientX - this.positionInitiale),
    );
  }

  @HostListener('document:pointerup')
  terminerRedimensionnement(): void {
    this.redimensionnementActif = false;
  }

  ngOnInit(): void {
    this.assignationIds = [...this.assignationIdsInitial];
    this.assignationGroupIds = [...this.assignationGroupIdsInitial];
    this.assignerTousUtilisateurs = this.assignerTousUtilisateursInitial;
    this.assignationExclueIds = [...this.assignationExclueIdsInitial];

    if (this.metadonnees) {
      this.titre = this.metadonnees.titre;
      this.description = this.metadonnees.description;
      this.objectifs = this.metadonnees.objectifs;
      this.modeCreation = this.metadonnees.modeCreation;
    }

    if (this.courseId) {
      this.chargerCoursExistant(this.courseId);
    }

    if (!this.courseId && this.modeCreation === 'manuelle') {
      this.ouvrirEditeur();
    }

    this.processus = this.classificationIds.processus;
    this.ligneProduction = this.classificationIds.ligne;
    this.plan = this.classificationIds.plan;
    this.fonction = this.classificationIds.fonction;

    if (!this.processus || !this.processusEstProduction) {
      return;
    }

    this.chargementPlpf = 'ligne';
    this.api.getLignesProduction(this.processus).subscribe({
      next: (options) => {
        this.lignesProduction = options;
        if (this.ligneProduction) {
          this.chargerPlansSelectionnes();
        } else {
          this.chargementPlpf = null;
        }
      },
      error: () => (this.chargementPlpf = null),
    });
  }

  private chargerPlansSelectionnes(): void {
    this.chargementPlpf = 'plan';
    this.api.getPlans(this.ligneProduction).subscribe({
      next: (options) => {
        this.plans = options;
        if (this.plan) {
          this.chargerFonctionsSelectionnees();
        } else {
          this.chargementPlpf = null;
        }
      },
      error: () => (this.chargementPlpf = null),
    });
  }

  private chargerFonctionsSelectionnees(): void {
    this.chargementPlpf = 'fonction';
    this.api.getFonctions(this.plan).subscribe({
      next: (options) => (this.fonctions = options),
      error: () => (this.chargementPlpf = null),
      complete: () => (this.chargementPlpf = null),
    });
  }

  private chargerCoursExistant(courseId: string): void {
    this.api.getCourse(courseId).subscribe({
      next: (course) => {
        this.coursEnregistreId = course.id;
        this.titre = course.titre;
        this.description = course.description ?? '';
        this.objectifs = course.objectifs ?? '';
        this.publicCible = course.public_cible ?? '';
        this.niveau = course.niveau ?? this.niveau;
        this.ton = course.ton ?? this.ton;
        this.processus = course.processus_id;
        this.ligneProduction = course.ligne_id ?? '';
        this.plan = course.plan_id ?? '';
        this.fonction = course.fonction_id ?? '';
        this.pdfUrl = course.pdf_url ?? '';
        this.assignationIds = course.assignations?.map((assignee) => assignee.id) ??
          (course.assignation_id ? [course.assignation_id] : []);
            const { modulesGestion, modules } = this.creationCoursPersistenceService.recupererModulesDepuisCours(
          course,
          this.creationCoursHelpers,
        );
        this.modulesGestion = modulesGestion;
        this.modules = modules;
        this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
        if (/^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl)) {
          this.modeEditionModulesPdf = true;
          const premierModule = this.modulesGestion[0] ?? this.modules[0];
          if (premierModule) {
            void this.ouvrirModuleDansEditeur(premierModule.code);
          } else {
            this.editorOuvert = true;
            this.pdfOuvert = false;
          }
        } else if (this.pdfUrl) {
          this.ouvrirPdfCours();
        } else {
          this.editorOuvert = true;
          this.pdfOuvert = false;
        }
        this.iaOuvert = false;
      },
      error: (error) => {
        console.error('Erreur lors du chargement du cours existant:', error);
        this.erreurSauvegarde = error.error?.detail ?? 'Impossible de charger le cours sélectionné.';
      },
    });
  }

  choisirProcessus(): void {
    this.ligneProduction = '';
    this.plan = '';
    this.fonction = '';
    this.lignesProduction = [];
    this.plans = [];
    this.fonctions = [];
    if (this.processus) {
      this.chargementPlpf = 'ligne';
      this.api.getLignesProduction(this.processus).subscribe({
        next: (options) => (this.lignesProduction = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  onLigneChange(ligneId: string): void {
    this.ligneProduction = ligneId;
    this.choisirLigne();
  }

  onPlanChange(planId: string): void {
    this.plan = planId;
    this.choisirPlan();
  }

  onFonctionChange(fonctionId: string): void {
    this.fonction = fonctionId;
  }

  choisirLigne(): void {
    this.plan = '';
    this.fonction = '';
    this.plans = [];
    this.fonctions = [];
    if (this.ligneProduction) {
      this.chargementPlpf = 'plan';
      this.api.getPlans(this.ligneProduction).subscribe({
        next: (options) => (this.plans = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  choisirPlan(): void {
    this.fonction = '';
    this.fonctions = [];
    if (this.plan) {
      this.chargementPlpf = 'fonction';
      this.api.getFonctions(this.plan).subscribe({
        next: (options) => (this.fonctions = options),
        complete: () => (this.chargementPlpf = null),
      });
    }
  }

  get processusSelectionne(): ParametrageOption | undefined {
    return this.processusOptions.find((option) => String(option.id) === this.processus);
  }

  get ligneSelectionnee(): ParametrageOption | undefined {
    return this.lignesProduction.find((option) => String(option.id) === this.ligneProduction);
  }

  get planSelectionne(): ParametrageOption | undefined {
    return this.plans.find((option) => String(option.id) === this.plan);
  }

  get fonctionSelectionnee(): ParametrageOption | undefined {
    return this.fonctions.find((option) => String(option.id) === this.fonction);
  }

  get processusEstProduction(): boolean {
    return this.classificationPlpf.processus.trim().toLocaleLowerCase('fr') === 'production';
  }

  modules: ModuleCours[] = [];
  modulesGestion: ModuleCours[] = [];


  ajouterModule(): void {
    const ordre = this.modulesGestion.length + 1;
    const modules = this.arborescenceService.ajouterModule(this.modulesGestion, ordre);
    this.modulesGestion = modules;
    this.arborescenceValidee = false;
  }

  ajouterLecon(moduleCode: string): void {
    const module = this.modules.find((item) => item.code === moduleCode);
    if (!module) {
      return;
    }

    this.modules = this.arborescenceService.ajouterLecon(this.modules, moduleCode);
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules, moduleCode);
    this.editorOuvert = true;
    this.iaOuvert = false;
    this.arborescenceValidee = false;
  }

  ajouterSousChapitre(parentCode: string): void {
    this.modules = this.arborescenceService.ajouterSousChapitre(this.modules, parentCode);
    const parent = this.arborescenceService.aplatirLecons(
      this.modules.flatMap((module) => module.lecons),
    ).find((lecon) => lecon.code === parentCode);
    this.selectionCode = parent?.sousChapitres?.at(-1)?.code ?? parentCode;
    this.editorOuvert = true;
    this.iaOuvert = false;
    this.arborescenceValidee = false;
  }

  supprimerModule(moduleCode: string): void {
    this.modules = this.arborescenceService.supprimerModule(
      this.modules,
      moduleCode,
      this.selectionCode,
    );
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  supprimerLecon(selection: { moduleCode: string; leconCode: string }): void {
    const resultat = this.arborescenceService.supprimerLecon(
      this.modules,
      selection.moduleCode,
      selection.leconCode,
      this.selectionCode,
    );

    this.modules = resultat.modules;
    this.selectionCode = resultat.selectionCode;
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }

  ouvrirEditeur(): void {
    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
  }

  retournerAImportDocument(): void {
    this.editorOuvert = false;
    this.pdfOuvert = false;
    this.iaOuvert = false;
  }

  get peutOuvrirPdf(): boolean {
    if (/^\/api\/courses\/[0-9a-f-]{36}\/pdf$/i.test(this.pdfUrl.trim())) {
      return true;
    }
    try {
      const parsed = new URL(this.pdfUrl.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  ouvrirPdfCours(page?: number, mode: 'pages' | 'document' = 'document'): void {
    const url = this.pdfUrl.trim();
    if (!this.peutOuvrirPdf) {
      this.erreurPdf = 'Saisissez un lien PDF commençant par http:// ou https://.';
      return;
    }
    this.modeApercuPdf = mode;

    const internalPdfMatch = url.match(/^\/api\/courses\/([0-9a-f-]{36})\/pdf$/i);
    if (internalPdfMatch) {
      this.api.getCoursePdf(internalPdfMatch[1]).subscribe({
        next: (pdf) => {
          if (this.pdfObjectUrl) {
            URL.revokeObjectURL(this.pdfObjectUrl);
          }
          this.pdfObjectUrl = URL.createObjectURL(pdf);
          const urlCible = page !== undefined
            ? `${this.pdfObjectUrl}#page=${page}`
            : this.pdfObjectUrl;
          this.pdfUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(urlCible);
          this.pdfNavigationVersion++;
          this.erreurPdf = '';
          this.pdfOuvert = true;
          this.editorOuvert = false;
          this.iaOuvert = false;
        },
        error: (error) => {
          this.erreurPdf = error.error?.detail ?? 'Impossible de charger le PDF du cours.';
        },
      });
      return;
    }

    const urlCible = page !== undefined ? `${url}${url.includes('#') ? '&' : '#'}page=${page}` : url;
    this.pdfUrl = url;
    this.pdfUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(urlCible);
    this.pdfNavigationVersion++;
    this.erreurPdf = '';
    this.pdfOuvert = true;
    this.editorOuvert = false;
    this.iaOuvert = false;
  }

  ouvrirInterfaceIa(): void {
    this.iaOuvert = true;
    this.editorOuvert = false;
    this.pdfOuvert = false;
  }

  onDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.documentSelection = file;
    this.pdfLocalEnregistre = false;
    this.docxLocalEnregistre = false;
    this.documentApercu = null;
    this.planPdfExtrait = null;
    this.modeExtractionDocx = null;
    this.nombrePagesDocx = 0;
    this.erreurPlanPdf = '';
    this.editorOuvert = false;
    this.iaOuvert = false;
    if (this.documentSelectionEstPdf) {
      void this.extrairePlanPdf(file);
    } else if (this.documentSelectionEstDocx) {
      this.extraireDocx(file);
    }
    console.log('Document sélectionné dans le projet :', file.name, file.type || 'Type non détecté');
  }

  private extraireDocx(file: File): void {
    this.chargementPlanPdf = true;
    this.erreurPlanPdf = '';
    this.creationCoursImportService.previsualiserDocx(
      file,
      this.coursSavingService,
      this.creationCoursHelpers,
      (preview) => {
        if (this.documentSelection !== file) {
          return;
        }

        this.planPdfExtrait = preview.planPdfExtrait;
        this.modeExtractionDocx = preview.modeExtractionDocx;
        this.nombrePagesDocx = preview.nombrePagesDocx;
        this.documentApercu = preview.documentApercu;
        this.chargementPlanPdf = false;
        this.editorOuvert = true;
        this.pdfOuvert = false;
      },
      (message) => {
        if (this.documentSelection !== file) {
          return;
        }
        this.planPdfExtrait = null;
        this.erreurPlanPdf = message;
        this.chargementPlanPdf = false;
      },
    );
  }

  private async extrairePlanPdf(file: File): Promise<void> {
    this.chargementPlanPdf = true;
    this.erreurPlanPdf = '';

    const resultat = await this.creationCoursImportService.extrairePlanPdf(file);
    if (this.documentSelection === file) {
      this.planPdfExtrait = resultat.modules;
      this.erreurPlanPdf = resultat.erreur ?? '';
      this.chargementPlanPdf = false;
    }
  }

  importerPlanPdfDansArborescence(): void {
    if (!this.planPdfExtrait?.length) return;
    if (
      this.modules.length > 0 &&
      !window.confirm('Remplacer l’arborescence actuelle par la structure extraite du document ?')
    ) {
      return;
    }
    this.modules = this.planPdfExtrait.map((module) => ({
      ...module,
      lecons: module.lecons.map((lecon) => this.creationCoursHelpers.copierLecon(lecon)),
    }));
    this.modulesGestion = [];
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
    this.editorOuvert = false;
    this.pdfOuvert = false;
  }

  get sourceSelectionnee(): boolean {
    return !!this.documentSelection;
  }

  get documentSelectionNom(): string {
    return this.documentSelection?.name ?? 'Aucun document';
  }

  get documentSelectionEstPdf(): boolean {
    return (
      this.documentSelection?.type.toLowerCase() === 'application/pdf' ||
      this.documentSelection?.name.toLowerCase().endsWith('.pdf') === true
    );
  }

  get documentSelectionEstDocx(): boolean {
    return this.documentSelection?.name.toLowerCase().endsWith('.docx') === true;
  }

  get documentSelectionPeutExtraire(): boolean {
    return this.documentSelectionEstPdf || this.documentSelectionEstDocx;
  }

  get documentPourApercu(): File | null {
    return this.documentApercu ?? this.documentSelection;
  }

  get nombreElementsPlanPdf(): number {
    return this.planPdfExtrait?.reduce(
      (total, module) => total + this.creationCoursSelectionService.compterLecons(module.lecons),
      0,
    ) ?? 0;
  }

  get leconSelectionnee(): LeconCours | undefined {
    return this.arborescenceService
      .aplatirLecons(this.modules.flatMap((module) => module.lecons))
      .find((lecon) => lecon.code === this.selectionCode);
  }
  get nombreLecons(): number {
    return this.creationCoursSelectionService.calculerCompteurs(
      this.modules,
      this.arborescenceService,
    ).total;
  }

  get nombreLeconsCompletes(): number {
    return this.creationCoursSelectionService.calculerCompteurs(
      this.modules,
      this.arborescenceService,
    ).completes;
  }

  selectionnerLecon(code: string): void {
    if (this.modeEditionModulesPdf && this.modules.some((module) => module.code === code)) {
      void this.ouvrirModuleDansEditeur(code);
      return;
    }

    const selection = this.creationCoursSelectionService.determinerActionSelection(
      this.modules,
      code,
      this.pdfUrl,
      this.documentSelectionPeutExtraire,
      this.arborescenceService,
      this.creationCoursHelpers,
    );

    this.selectionCode = selection.selectionCode;
    this.pdfNavigationVersion++;

    if (selection.ouvrirPdf && selection.pagePdf !== undefined) {
      this.modeApercuPdf = 'document';
      this.ouvrirPdfCours(selection.pagePdf);
      return;
    }

    if (selection.ouvrirEditeur) {
      this.editorOuvert = true;
      this.pdfOuvert = false;
      this.iaOuvert = false;
      return;
    }

    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
  }

  selectionnerModuleStructure(moduleCode: string): void {
    if (this.modeEditionModulesPdf) {
      void this.ouvrirModuleDansEditeur(moduleCode);
      return;
    }

    this.selectionCode = moduleCode;
    this.modeApercuPdf = 'pages';
    this.pdfOuvert = true;
    this.editorOuvert = false;
    this.iaOuvert = false;
    void this.chargerApercuPagesModule(moduleCode);

    if (!this.pdfUrlSecurisee && this.peutOuvrirPdf) {
      this.ouvrirPdfCours(undefined, 'pages');
    } else {
      this.changeDetectorRef.markForCheck();
    }
  }

  selectionnerLeconDepuisApercu(code: string): void {
    this.selectionCode = code;
  }

  afficherPagesA4(): void {
    this.modeApercuPdf = 'pages';
  }

  afficherPdfSource(): void {
    this.ouvrirPdfCours(undefined, 'document');
  }

  private async ouvrirModuleDansEditeur(moduleCode: string): Promise<void> {
    if (this.moduleEditeurEnCours === moduleCode) {
      return;
    }

    if (this.moduleEditeurEnCours) {
      this.editeurCours?.emettreContenu();
      this.libererUrlsTemporairesImages();
    }

    this.modeEditionModulesPdf = true;
    this.moduleEditeurEnCours = moduleCode;
    this.selectionCode = moduleCode;
    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
    this.contenuModuleEditeur = '';
    this.chargementApercuPagesModule = true;
    this.erreurApercuPagesModule = '';
    this.changeDetectorRef.markForCheck();

    const module = this.modulesGestion.find((item) => item.code === moduleCode);
    if (!module) {
      this.erreurApercuPagesModule = 'Le module sélectionné est introuvable.';
      this.chargementApercuPagesModule = false;
      this.changeDetectorRef.markForCheck();
      return;
    }

    try {
      if (module.contenu?.trim()) {
        this.contenuModuleEditeur = await this.hydraterImagesModule(module.contenu);
        return;
      }

      const apercu = await this.chargerApercuPagesModule(moduleCode);
      if (!apercu) {
        throw new Error(this.erreurApercuPagesModule || 'Impossible de charger les pages du module.');
      }
      if (!module.id || !this.coursEnregistreId) {
        throw new Error('Enregistrez le cours avant de préparer les pages du module.');
      }

      const pagesPersistantes: string[] = [];
      const pagesEditeur: string[] = [];
      for (const page of apercu.pages) {
        const blob = this.convertirImageDataUrlEnBlob(page.image);
        const image = new File([blob], `page-${page.numeroPage}.webp`, { type: 'image/webp' });
        const response = await firstValueFrom(
          this.api.uploadCourseModulePage(
            this.coursEnregistreId,
            module.id,
            page.numeroPage,
            image,
          ),
        );
        const urlTemporaire = URL.createObjectURL(blob);
        this.objectUrlsImages.add(urlTemporaire);
        this.urlsTemporairesImages.set(urlTemporaire, response.url);
        const imageHtml = `<img src="${response.url}" alt="Page ${page.numeroPage} du module" style="display:block;width:100%;height:auto;max-width:900px;margin:0 auto" />`;
        pagesPersistantes.push(`<p>${imageHtml}</p>`);
        pagesEditeur.push(`<p>${imageHtml.replace(response.url, urlTemporaire)}</p>`);
      }

      const contenu = pagesPersistantes.join('\n');
      this.modulesGestion = this.modulesGestion.map((item) =>
        item.code === moduleCode ? { ...item, contenu } : item,
      );
      this.modules = this.modules.map((item) =>
        item.code === moduleCode ? { ...item, contenu } : item,
      );
      this.contenuModuleEditeur = pagesEditeur.join('\n');
      this.apercusPagesModules.delete(moduleCode);
      this.apercuPagesModule = null;
    } catch (error) {
      this.erreurApercuPagesModule = error instanceof Error
        ? error.message
        : 'Impossible de préparer les pages A4 du module.';
    } finally {
      this.chargementApercuPagesModule = false;
      this.changeDetectorRef.markForCheck();
    }
  }

  private async hydraterImagesModule(contenu: string): Promise<string> {
    const references = [...contenu.matchAll(/src=(['"])(\/api\/courses\/([0-9a-f-]{36})\/modules\/([0-9a-f-]{36})\/pages\/(\d+))\1/gi)];
    let contenuEditeur = contenu;

    for (const reference of references) {
      const urlPersistante = reference[2];
      const [, , courseId, moduleId, pageNumber] = reference;
      const blob = await firstValueFrom(
        this.api.getCourseModulePage(courseId, moduleId, Number(pageNumber)),
      );
      const urlTemporaire = URL.createObjectURL(blob);
      this.objectUrlsImages.add(urlTemporaire);
      this.urlsTemporairesImages.set(urlTemporaire, urlPersistante);
      contenuEditeur = contenuEditeur.split(urlPersistante).join(urlTemporaire);
    }

    return contenuEditeur;
  }

  private convertirImageDataUrlEnBlob(dataUrl: string): Blob {
    const [metadata, base64] = dataUrl.split(',', 2);
    if (!metadata?.startsWith('data:image/webp;base64') || !base64) {
      throw new Error('Le rendu de page PDF n’a pas produit une image WebP valide.');
    }

    const imageBytes = atob(base64);
    const bytes = new Uint8Array(imageBytes.length);
    for (let index = 0; index < imageBytes.length; index++) {
      bytes[index] = imageBytes.charCodeAt(index);
    }
    return new Blob([bytes], { type: 'image/webp' });
  }

  private libererUrlsTemporairesImages(): void {
    for (const url of this.objectUrlsImages) {
      URL.revokeObjectURL(url);
      this.urlsTemporairesImages.delete(url);
    }
    this.objectUrlsImages.clear();
    this.urlsTemporairesImages.clear();
  }

  private async chargerApercuPagesModule(code: string): Promise<ApercuPagesModule | null> {
    const requete = ++this.requeteApercuModule;
    const module = this.modules.find(
      (item) => code === item.code || code.startsWith(`${item.code}.`),
    );
    this.apercuPagesModule = null;
    this.erreurApercuPagesModule = '';
    this.modeApercuPdf = 'pages';

    if (!module?.pagePdf) {
      this.chargementApercuPagesModule = false;
      this.changeDetectorRef.markForCheck();
      this.erreurApercuPagesModule = 'La page de début de ce module est inconnue.';
      return null;
    }

    const cached = this.apercusPagesModules.get(module.code);
    if (cached) {
      this.apercuPagesModule = cached;
      this.chargementApercuPagesModule = false;
      this.changeDetectorRef.markForCheck();
      return cached;
    }

    this.chargementApercuPagesModule = true;
    this.changeDetectorRef.markForCheck();

    try {
      const fichierPdf = await this.obtenirFichierPdfPourApercu();
      if (!fichierPdf) {
        throw new Error('Importez le PDF dans LumiMind pour générer les pages A4 du module.');
      }

      const prochainePage = this.modules
        .map((item) => item.pagePdf)
        .filter((page): page is number => page !== undefined && page > module.pagePdf!)
        .sort((premiere, seconde) => premiere - seconde)[0];
      const apercu = await this.creationCoursImportService.genererApercuPagesModule(
        fichierPdf,
        module,
        prochainePage,
      );

      if (requete !== this.requeteApercuModule) {
        return null;
      }
      this.apercusPagesModules.set(module.code, apercu);
      this.apercuPagesModule = apercu;
      return apercu;
    } catch (error) {
      if (requete === this.requeteApercuModule) {
        this.erreurApercuPagesModule = error instanceof Error
          ? error.message
          : 'Impossible de générer les pages A4 du module.';
      }
      return null;
    } finally {
      if (requete === this.requeteApercuModule) {
        this.chargementApercuPagesModule = false;
        this.changeDetectorRef.markForCheck();
      }
    }
  }

  private async obtenirFichierPdfPourApercu(): Promise<File | null> {
    const documentLocal = this.documentPourApercu;
    if (
      documentLocal &&
      (documentLocal.type.toLowerCase() === 'application/pdf' ||
        documentLocal.name.toLowerCase().endsWith('.pdf'))
    ) {
      return documentLocal;
    }

    const pdfInterne = this.pdfUrl.match(/^\/api\/courses\/([0-9a-f-]{36})\/pdf$/i);
    if (!pdfInterne) {
      return null;
    }

    const blob = await firstValueFrom(this.api.getCoursePdf(pdfInterne[1]));
    return new File([blob], 'cours.pdf', { type: 'application/pdf' });
  }

  mettreAJourTitre(element: { type: 'module' | 'lecon'; code: string; titre: string }): void {
    this.arborescenceValidee = false;
    this.modules = this.arborescenceService.mettreAJourTitre(this.modules, element);
  }

  mettreAJourModules(modules: ModuleCours[]): void {
    this.modulesGestion = modules;
    const selectionExiste = this.arborescenceService
      .aplatirLecons(this.modulesGestion.flatMap((module) => module.lecons))
      .some((lecon) => lecon.code === this.selectionCode);
    if (!selectionExiste) {
      this.selectionCode = this.arborescenceService.premiereLecon(this.modulesGestion);
    }
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
  }
  validerArborescence(): void {
    this.arborescenceValidee = true;
    this.erreurSauvegarde = '';
  }

  enregistrerDepuisStructure(): void {
    this.validerArborescence();
    this.sauvegarderCours();
  }
  mettreAJourContenu(contenu: string): void {
    if (this.modeEditionModulesPdf) {
      let contenuPersistant = contenu;
      for (const [urlTemporaire, urlPersistante] of this.urlsTemporairesImages) {
        contenuPersistant = contenuPersistant.split(urlTemporaire).join(urlPersistante);
      }

      const moduleCode = this.selectionCode;
      this.modulesGestion = this.modulesGestion.map((module) =>
        module.code === moduleCode ? { ...module, contenu: contenuPersistant } : module,
      );
      this.modules = this.modules.map((module) =>
        module.code === moduleCode ? { ...module, contenu: contenuPersistant } : module,
      );
      return;
    }

    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = !!contenu.trim();
    }
  }
  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = '<p>Contenu généré à partir des sources sélectionnées.</p><p>Relisez et ajustez cette leçon avant validation N1.</p>';
      lecon.complete = true;
    }
  }
  sauvegarderCours(): void {
    const validationErreur = this.creationCoursPersistenceService.verifierAvantSauvegarde({
      processus: this.processus,
      ligneProduction: this.ligneProduction,
      plan: this.plan,
      fonction: this.fonction,
      assignationIds: this.assignationIds,
      assignationGroupIds: this.assignationGroupIds,
      assignerTousUtilisateurs: this.assignerTousUtilisateurs,
      assignationExclueIds: this.assignationExclueIds,
      titre: this.titre,
      description: this.description,
      objectifs: this.objectifs,
      publicCible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
      pdfUrl: this.pdfUrl,
      modules: this.modules,
      modulesGestion: this.modulesGestion,
      documentSelectionPeutExtraire: this.documentSelectionPeutExtraire,
      processusEstProduction: this.processusEstProduction,
    });

    if (validationErreur) {
      this.erreurSauvegarde = validationErreur;
      return;
    }

    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';

    const courseData = this.creationCoursPersistenceService.construireCoursePayload(
      {
        processus: this.processus,
        ligneProduction: this.ligneProduction,
        plan: this.plan,
        fonction: this.fonction,
        assignationIds: this.assignationIds,
        assignationGroupIds: this.assignationGroupIds,
        assignerTousUtilisateurs: this.assignerTousUtilisateurs,
        assignationExclueIds: this.assignationExclueIds,
        titre: this.titre,
        description: this.description,
        objectifs: this.objectifs,
        publicCible: this.publicCible,
        niveau: this.niveau,
        ton: this.ton,
        pdfUrl: this.pdfUrl,
        modules: this.modules,
        modulesGestion: this.modulesGestion,
        documentSelectionPeutExtraire: this.documentSelectionPeutExtraire,
        processusEstProduction: this.processusEstProduction,
      },
      this.creationCoursHelpers,
    );

    const flux = !this.coursEnregistreId
      ? this.coursSavingService.sauvegarder(courseData)
      : this.coursSavingService.sauvegarder(courseData, this.coursEnregistreId);

    flux.subscribe({
      next: ({ cours }) => {
        this.sauvegarderPdfLocalOuTerminer(cours);
      },
      error: (error) => {
        console.error('Erreur lors de la sauvegarde du cours:', error);
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la sauvegarde du cours. Veuillez réessayer.';
      },
    });
  }

  private sauvegarderPdfLocalOuTerminer(cours: Course): void {
    if (this.documentSelectionEstDocx && !this.docxLocalEnregistre && this.documentSelection) {
      this.coursEnregistreId = cours.id;
      this.coursSavingService.sauvegarderDocx(cours.id, this.documentSelection).subscribe({
        next: (coursMisAJour) => {
          this.pdfUrl = coursMisAJour.pdf_url ?? '';
          this.docxLocalEnregistre = true;
          this.modeEditionModulesPdf = true;
          this.terminerSauvegardeCours(coursMisAJour);
          this.ouvrirPremierModuleDansEditeur();
        },
        error: (error) => {
          this.sauvegardeEnCours = false;
          this.erreurSauvegarde =
            error.error?.detail ?? 'Le cours est enregistré, mais le DOCX n’a pas pu être converti et sauvegardé.';
        },
      });
      return;
    }

    const fichierPdf = this.documentSelectionEstPdf && !this.pdfLocalEnregistre
      ? this.documentSelection
      : null;
    if (!fichierPdf) {
      this.terminerSauvegardeCours(cours);
      return;
    }

    this.coursEnregistreId = cours.id;
    this.coursSavingService.sauvegarderPdf(cours.id, fichierPdf).subscribe({
      next: (coursMisAJour) => {
        this.pdfUrl = coursMisAJour.pdf_url ?? '';
        this.pdfLocalEnregistre = true;
        this.modeEditionModulesPdf = true;
        this.terminerSauvegardeCours(coursMisAJour);
        this.ouvrirPremierModuleDansEditeur();
      },
      error: (error) => {
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde =
          error.error?.detail ?? 'Le cours est enregistré, mais le PDF n’a pas pu être sauvegardé.';
      },
    });
  }

  private terminerSauvegardeCours(cours: Course): void {
    const selectionCode = this.selectionCode;
    const { modulesGestion, modules } = this.creationCoursPersistenceService.recupererModulesDepuisCours(
      cours,
      this.creationCoursHelpers,
    );
    this.modulesGestion = modulesGestion;
    this.modules = modules;
    this.coursEnregistreId = cours.id;
    this.selectionCode = this.modeEditionModulesPdf && selectionCode
      ? selectionCode
      : this.arborescenceService.premiereLecon(this.modules);
    this.sauvegardeEnCours = false;
    if (!this.modeEditionModulesPdf) {
      this.editeurCours?.afficherApercu();
    }
  }

  private ouvrirPremierModuleDansEditeur(): void {
    const premierModule = this.modulesGestion[0] ?? this.modules[0];
    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
    if (premierModule) {
      void this.ouvrirModuleDansEditeur(premierModule.code);
    } else {
      this.changeDetectorRef.markForCheck();
    }
  }
}
