import { Component, HostListener, Input, OnInit, ViewChild } from '@angular/core';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Course, CourseMetadata } from '../../../core/models/cours.model';
import { PlpfSelectComponent } from '../components/plpf-select/plpf-select.component';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';
import { GestionModulesComponent } from './components/gestion-modules/gestion-modules.component';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { ArborescenceService } from './services/arborescence.service';
import { CoursSavingService } from './services/cours-saving.service';
import {
  ApiService,
  CourseCreate,
  CourseModuleCreate,
  CourseModule,
  CourseLessonCreate,
  Lesson,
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
export class CreationCoursPage implements OnInit {
  @ViewChild(EditeurComponent) private editeurCours?: EditeurComponent;
  @Input() classificationPlpf = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() classificationIds = { processus: '', ligne: '', plan: '', fonction: '' };
  @Input() assignationIdsInitial: string[] = [];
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
  planPdfExtrait: ModuleCours[] | null = null;
  chargementPlanPdf = false;
  erreurPlanPdf = '';
  pdfUrl = '';
  pdfOuvert = false;
  pdfUrlSecurisee: SafeResourceUrl | null = null;
  private pdfObjectUrl: string | null = null;
  pdfNavigationVersion = 0;
  erreurPdf = '';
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

  constructor(
    private readonly api: ApiService,
    private readonly arborescenceService: ArborescenceService,
    private readonly coursSavingService: CoursSavingService,
    private readonly sanitizer: DomSanitizer,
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
        const modulesGeres = (course.modules ?? []).map((module, moduleIndex) =>
          this.adapterModuleCours(module, moduleIndex),
        );
        this.modulesGestion = modulesGeres;
        this.modules = course.source_modules?.length
          ? course.source_modules.map((module, moduleIndex) =>
              this.adapterSourceModuleCours(module, moduleIndex),
            )
          : modulesGeres;
        this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
        if (this.pdfUrl) {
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

  private adapterModuleCours(module: CourseModule, moduleIndex: number): ModuleCours {
    const code = String(moduleIndex + 1).padStart(2, '0');
    return {
      id: module.id,
      code,
      titre: module.titre,
      pagePdf: module.page_pdf ?? undefined,
      lecons: module.lecons.map((lecon, index) =>
        this.adapterLeconCours(lecon, code, [index + 1]),
      ),
    };
  }

  private adapterLeconCours(lecon: Lesson, moduleCode: string, chemin: number[]): LeconCours {
    return {
      id: lecon.id,
      code: `${moduleCode}.${chemin.join('.')}`,
      titre: lecon.titre,
      complete: Boolean(lecon.contenu_texte?.trim()),
      contenu: lecon.contenu_texte ?? '',
      pagePdf: lecon.page_pdf ?? undefined,
      sousChapitres: (lecon.sous_chapitres ?? []).map((sousChapitre, index) =>
        this.adapterLeconCours(sousChapitre, moduleCode, [...chemin, index + 1]),
      ),
    };
  }

  private adapterSourceModuleCours(module: CourseModuleCreate, moduleIndex: number): ModuleCours {
    const code = String(moduleIndex + 1).padStart(2, '0');
    return {
      id: module.id,
      code,
      titre: module.titre,
      pagePdf: module.page_pdf ?? undefined,
      lecons: module.lecons.map((lecon, index) =>
        this.adapterSourceLeconCours(lecon, code, [index + 1]),
      ),
    };
  }

  private adapterSourceLeconCours(
    lecon: CourseLessonCreate,
    moduleCode: string,
    chemin: number[],
  ): LeconCours {
    return {
      id: lecon.id,
      code: `${moduleCode}.${chemin.join('.')}`,
      titre: lecon.titre,
      complete: Boolean(lecon.contenu_texte?.trim()),
      contenu: lecon.contenu_texte ?? '',
      pagePdf: lecon.page_pdf ?? undefined,
      sousChapitres: (lecon.sous_chapitres ?? []).map((sousChapitre, index) =>
        this.adapterSourceLeconCours(sousChapitre, moduleCode, [...chemin, index + 1]),
      ),
    };
  }

  private versPayloadLecon(lecon: LeconCours): CourseLessonCreate {
    return {
      id: lecon.id,
      titre: lecon.titre.trim(),
      page_pdf: lecon.pagePdf ?? null,
      contenu_texte: lecon.contenu,
      duree_estimee: 15,
      sous_chapitres: (lecon.sousChapitres ?? []).map((sousChapitre) =>
        this.versPayloadLecon(sousChapitre),
      ),
    };
  }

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

  ouvrirPdfCours(page?: number): void {
    const url = this.pdfUrl.trim();
    if (!this.peutOuvrirPdf) {
      this.erreurPdf = 'Saisissez un lien PDF commençant par http:// ou https://.';
      return;
    }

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
    this.planPdfExtrait = null;
    this.erreurPlanPdf = '';
    this.editorOuvert = false;
    this.iaOuvert = false;
    if (this.documentSelectionEstPdf) {
      void this.extrairePlanPdf(file);
    }
    console.log('Document sélectionné dans le projet :', file.name, file.type || 'Type non détecté');
  }

  private async extrairePlanPdf(file: File): Promise<void> {
    this.chargementPlanPdf = true;
    this.erreurPlanPdf = '';
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'assets/pdf.worker.min.mjs',
        document.baseURI,
      ).toString();
      const chargementPdf = pdfjs.getDocument({ data: await file.arrayBuffer() });
      const documentPdf = await chargementPdf.promise;
      try {
        const signets = await documentPdf.getOutline();
        if (!signets?.length) {
          if (this.documentSelection === file) {
            this.planPdfExtrait = [];
            this.erreurPlanPdf = 'Ce PDF ne contient pas de table des matières intégrée.';
          }
          return;
        }

        type SignetPdf = NonNullable<Awaited<ReturnType<typeof documentPdf.getOutline>>>[number];
        const pageDuSignet = async (destinationNom: string | any[] | null): Promise<number | undefined> => {
          if (!destinationNom) return undefined;
          const destination = typeof destinationNom === 'string'
            ? await documentPdf.getDestination(destinationNom)
            : destinationNom;
          const pageReference = destination?.[0];
          if (pageReference && typeof pageReference === 'object') {
            return (
              (await documentPdf.getPageIndex(
                pageReference as Parameters<typeof documentPdf.getPageIndex>[0],
              )) + 1
            );
          }
          return typeof pageReference === 'number' ? pageReference + 1 : undefined;
        };

        const construireChapitre = async (
          signet: SignetPdf,
          moduleCode: string,
          chemin: number[],
        ): Promise<LeconCours> => ({
          code: `${moduleCode}.${chemin.join('.')}`,
          titre: signet.title.replace(/\s+/g, ' ').trim() || 'Sans titre',
          complete: false,
          contenu: '',
          pagePdf: await pageDuSignet(signet.dest),
          sousChapitres: await Promise.all(
            signet.items.map((enfant, index) =>
              construireChapitre(enfant, moduleCode, [...chemin, index + 1]),
            ),
          ),
        });

        const modules = await Promise.all(
          signets.map(async (signet, index) => {
            const code = String(index + 1).padStart(2, '0');
            return {
              code,
              titre: signet.title.replace(/\s+/g, ' ').trim() || `Module ${index + 1}`,
              pagePdf: await pageDuSignet(signet.dest),
              lecons: await Promise.all(
                signet.items.map((enfant, enfantIndex) =>
                  construireChapitre(enfant, code, [enfantIndex + 1]),
                ),
              ),
            };
          }),
        );
        if (this.documentSelection === file) this.planPdfExtrait = modules;
      } finally {
        await chargementPdf.destroy();
      }
    } catch {
      if (this.documentSelection === file) {
        this.planPdfExtrait = null;
        this.erreurPlanPdf = 'Impossible de lire la table des matières de ce PDF.';
      }
    } finally {
      if (this.documentSelection === file) this.chargementPlanPdf = false;
    }
  }

  importerPlanPdfDansArborescence(): void {
    if (!this.planPdfExtrait?.length) return;
    if (
      this.modules.length > 0 &&
      !window.confirm('Remplacer l’arborescence actuelle par la table des matières du PDF ?')
    ) {
      return;
    }
    this.modules = this.planPdfExtrait.map((module) => ({
      ...module,
      lecons: module.lecons.map((lecon) => this.copierLecon(lecon)),
    }));
    this.modulesGestion = [];
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.arborescenceValidee = false;
    this.erreurSauvegarde = '';
    this.editorOuvert = false;
    this.pdfOuvert = false;
  }

  private copierLecon(lecon: LeconCours): LeconCours {
    return {
      ...lecon,
      sousChapitres: (lecon.sousChapitres ?? []).map((sousChapitre) =>
        this.copierLecon(sousChapitre),
      ),
    };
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

  get nombreElementsPlanPdf(): number {
    const compter = (lecons: LeconCours[]): number =>
      lecons.reduce(
        (total, lecon) => total + 1 + compter(lecon.sousChapitres ?? []),
        0,
      );
    return this.planPdfExtrait?.reduce(
      (total, module) => total + compter(module.lecons),
      0,
    ) ?? 0;
  }

  get leconSelectionnee(): LeconCours | undefined {
    return this.arborescenceService
      .aplatirLecons(this.modules.flatMap((module) => module.lecons))
      .find((lecon) => lecon.code === this.selectionCode);
  }
  get nombreLecons(): number {
    return this.arborescenceService.aplatirLecons(
      this.modules.flatMap((module) => module.lecons),
    ).length;
  }

  get nombreLeconsCompletes(): number {
    return this.arborescenceService
      .aplatirLecons(this.modules.flatMap((module) => module.lecons))
      .filter((lecon) => lecon.complete).length;
  }

  private trouverPagePdfParCode(code: string): number | undefined {
    const trouverPremierePage = (lecons: LeconCours[]): number | undefined => {
      for (const lecon of lecons) {
        if (lecon.pagePdf) {
          return lecon.pagePdf;
        }
        const pageDescendant = trouverPremierePage(lecon.sousChapitres ?? []);
        if (pageDescendant !== undefined) {
          return pageDescendant;
        }
      }
      return undefined;
    };

    const module = this.modules.find((item) => item.code === code);
    if (module) {
      if (module.pagePdf) {
        return module.pagePdf;
      }
      return trouverPremierePage(module.lecons);
    }

    const lecons = this.arborescenceService.aplatirLecons(this.modules.flatMap((item) => item.lecons));
    const lecon = lecons.find((item) => item.code === code);
    return lecon?.pagePdf ?? trouverPremierePage(lecons.filter((item) => item.code.startsWith(code)));
  }

  selectionnerLecon(code: string): void {
    this.selectionCode = code;
    this.pdfNavigationVersion++;
    const pagePdf = this.trouverPagePdfParCode(code);

    if (pagePdf && this.pdfUrl.trim()) {
      this.ouvrirPdfCours(pagePdf);
      return;
    }

    if (pagePdf && this.documentSelectionEstPdf) {
      this.editorOuvert = true;
      this.pdfOuvert = false;
      this.iaOuvert = false;
      return;
    }

    this.editorOuvert = true;
    this.pdfOuvert = false;
    this.iaOuvert = false;
  }

  selectionnerLeconDepuisApercu(code: string): void {
    this.selectionCode = code;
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
  mettreAJourContenu(contenu: string): void {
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
  // Integration with backend course API
  sauvegarderCours(): void {
    if (!this.processus || (this.processusEstProduction && (!this.ligneProduction || !this.plan || !this.fonction))) {
      alert('Veuillez compléter les paramètres PLPF requis avant de sauvegarder.');
      return;
    }

    if (!this.titre.trim()) {
      this.erreurSauvegarde = 'Le titre du cours est obligatoire.';
      return;
    }

    const structureModules = this.modulesGestion.length ? this.modulesGestion : this.modules;
    const toutesLesLecons = this.arborescenceService.aplatirLecons(
      structureModules.flatMap((module) => module.lecons),
    );
    const pdfAssocie = this.documentSelectionEstPdf || !!this.pdfUrl.trim();
    if (
      structureModules.some((module) => !module.titre.trim()) ||
      toutesLesLecons.some(
        (lecon) => !lecon.titre.trim() || (!pdfAssocie && !lecon.contenu.trim()),
      ) ||
      (structureModules.length > 0 && toutesLesLecons.length === 0) ||
      (structureModules.length === 0 && !pdfAssocie)
    ) {
      this.erreurSauvegarde =
        'Ajoutez un PDF ou complétez les leçons avant l’enregistrement.';
      return;
    }

    this.sauvegardeEnCours = true;
    this.erreurSauvegarde = '';

    const courseData: CourseCreate = {
      processus_id: this.processus,
      ligne_id: this.ligneProduction || null,
      plan_id: this.plan || null,
      fonction_id: this.fonction || null,
      assignation_ids: this.assignationIds,
      assignation_id: this.assignationIds[0] ?? null,
      assigner_tous_utilisateurs: this.assignerTousUtilisateurs,
      assignation_exclue_ids: this.assignationExclueIds,
      titre: this.titre,
      description: this.description || this.objectifs,
      objectifs: this.objectifs,
      public_cible: this.publicCible,
      niveau: this.niveau,
      ton: this.ton,
      pdf_url: this.pdfUrl.trim() || null,
      source_modules: this.modules.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        lecons: module.lecons.map((lecon) => this.versPayloadLecon(lecon)),
      })),
      modules: structureModules.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        lecons: module.lecons.map((lecon) => this.versPayloadLecon(lecon)),
      })),
    };

    if (!this.coursEnregistreId) {
      this.coursSavingService.sauvegarder(courseData).subscribe({
        next: ({ cours }) => {
            this.sauvegarderPdfLocalOuTerminer(cours);
          },
        error: (error) => {
          console.error('Erreur lors de la sauvegarde du cours:', error);
          this.sauvegardeEnCours = false;
          this.erreurSauvegarde = error.error?.detail ?? 'Erreur lors de la sauvegarde du cours. Veuillez réessayer.';
        },
      });
      return;
    }

    this.coursSavingService.sauvegarder(courseData, this.coursEnregistreId).subscribe({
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
        this.terminerSauvegardeCours(coursMisAJour);
        this.ouvrirPdfCours(this.trouverPagePdfParCode(this.selectionCode));
      },
      error: (error) => {
        this.sauvegardeEnCours = false;
        this.erreurSauvegarde =
          error.error?.detail ?? 'Le cours est enregistré, mais le PDF n’a pas pu être sauvegardé.';
      },
    });
  }

  private terminerSauvegardeCours(cours: Course): void {
    const modulesGeres = (cours.modules ?? []).map((module, moduleIndex) =>
      this.adapterModuleCours(module, moduleIndex),
    );
    this.modulesGestion = modulesGeres;
    this.modules = cours.source_modules?.length
      ? cours.source_modules.map((module, moduleIndex) =>
          this.adapterSourceModuleCours(module, moduleIndex),
        )
      : modulesGeres;
    this.coursEnregistreId = cours.id;
    this.selectionCode = this.arborescenceService.premiereLecon(this.modules);
    this.sauvegardeEnCours = false;
    this.editeurCours?.afficherApercu();
  }
}
