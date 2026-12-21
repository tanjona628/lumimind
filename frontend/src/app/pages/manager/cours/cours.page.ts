import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  QueryList,
  ViewChild,
  ViewChildren,
  SimpleChanges,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, switchMap, take, timeout } from 'rxjs';

import { QuizPage } from '../quiz/quiz.page';
import { CourseLessonCreate, Quiz, QuizAudienceSettings } from '../../../services/api/api.services';
import { QuizAudienceSelectorComponent } from '../quiz/editor/quiz-audience-selector.component';
import { DocxViewerComponent } from '../creation-cours/components/docx-viewer/docx-viewer.component';
import { CreationCoursPdfPreviewService } from '../creation-cours/services/documents/pdf/creation-cours-pdf-preview.service';
import { CreationCoursDocxPreviewService } from '../creation-cours/services/documents/docx/creation-cours-docx-preview.service';
import { LeconCours } from '../creation-cours/creation-cours.models';
import { PptxViewerHostComponent } from '../../../shared/pptx-viewer-host.component';
import { DatePickerComponent } from '../../../shared/date-picker.component';
import { CourseTrackingPage } from './course-tracking.page';
import { CoursCatalogue, CoursCatalogueFacade, ProcessusTable } from './cours-catalogue.facade';
import { DocumentApercu, LIBELLES_STATUT, ModuleApercu } from './data/cours-apercu';
import { GlobalContentExportService } from './global-content-export.service';
import { CourseDetailExportService } from './course-detail-export.service';
import { ManagerGlobalSaveAction } from '../shared/manager-global-save-action';

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    QuizPage,
    QuizAudienceSelectorComponent,
    DocxViewerComponent,
    PptxViewerHostComponent,
    DatePickerComponent,
    CourseTrackingPage,
  ],
  templateUrl: './cours.page.html',
})
export class CoursPage implements OnInit, OnChanges, OnDestroy {
  @Input() courseIdBanqueDemandee: string | null = null;
  @Input() homeNavigationRequest = 0;
  @Input() peutExporter = false;
  @Output() creationDemandee = new EventEmitter<void>();
  @Output() coursContinue = new EventEmitter<string>();
  @Output() banqueQuestionsDemandeeConsommee = new EventEmitter<string>();
  @ViewChild(QuizPage) quizPage?: QuizPage;
  @ViewChildren('moduleRow') private moduleRows?: QueryList<ElementRef<HTMLButtonElement>>;
  private courseLeftColumnElement: HTMLElement | null = null;
  private courseOutlineElement: HTMLElement | null = null;
  private outlineHeightObserver: ResizeObserver | null = null;

  @ViewChild('courseLeftColumn')
  set courseLeftColumnRef(element: ElementRef<HTMLElement> | undefined) {
    this.outlineHeightObserver?.disconnect();
    this.outlineHeightObserver = null;
    this.courseLeftColumnElement = element?.nativeElement ?? null;
    if (this.courseLeftColumnElement && typeof ResizeObserver !== 'undefined') {
      this.outlineHeightObserver = new ResizeObserver(() => this.synchroniserHauteurToc());
      this.outlineHeightObserver.observe(this.courseLeftColumnElement);
    }
    queueMicrotask(() => this.synchroniserHauteurToc());
  }

  @ViewChild('courseOutline')
  set courseOutlineRef(element: ElementRef<HTMLElement> | undefined) {
    this.courseOutlineElement = element?.nativeElement ?? null;
    this.synchroniserHauteurToc();
  }

  get globalSaveAction(): ManagerGlobalSaveAction | null {
    return this.quizsDuCoursOuverts ? this.quizPage?.globalSaveAction ?? null : null;
  }

  enregistrerGlobalement(): void {
    this.quizPage?.enregistrerGlobalement();
  }

  readonly cours = signal<CoursCatalogue[]>([]);
  readonly chargement = signal(true);
  readonly erreurChargement = signal('');

  selectedCourse: CoursCatalogue | null = null;
  documentActif: DocumentApercu | null = null;
  documentListeOuverte = true;
  moduleActifKey: string | null = null;
  moduleTocOuvertKey: string | null = null;
  chargementCouverture = false;
  erreurCouverture = '';
  couverturePdf: string | null = null;
  couvertureDocx: File | null = null;
  couverturePptx: ArrayBuffer | null = null;
  chargementTocDocx = false;
  private versionCouverture = 0;
  private readonly modulesDocxExtraits = new Map<string, ModuleApercu[]>();
  private readonly extractionsDocxEnCours = new Set<string>();
  menuActionsOuvert = false;
  ajoutObjectifOuvert = false;
  objectifNouveau = '';
  sauvegardeObjectifEnCours = false;
  suiviCoursOuvert = false;
  quizsDuCoursOuverts = false;
  modeQuestionsCours: 'banque' | 'quiz' = 'banque';
  demarrerCreationQuizInitiale = false;
  popupCreationQuizOuvert = false;
  titreQuizInitial = '';
  titreIntroductionQuizInitial = '';
  quizsCoursEnChargement = false;
  erreurChargementQuizsCours = '';
  private quizCountByCourse = new Map<string, number>();
  private questionCountByCourse = new Map<string, number>();
  private associatedQuizCountByCourse = new Map<string, number>();
  private quizzesByCourse = new Map<string, Quiz[]>();
  coursASupprimer: CoursCatalogue | null = null;
  suppressionEnCours = false;
  erreurAction = '';
  exportEnCours = false;
  erreurExport = '';
  exportDetailQuizId: string | null = null;
  erreurExportDetail = '';
  audiencePlanificationOuverte = false;
  sauvegardeAudienceEnCours = false;
  erreurAudiencePlanification = '';
  audienceCours: QuizAudienceSettings = this.audienceParDefaut();
  datePublicationCours = '';
  dateFinAccesCours = '';
  dateFinPublicationQuiz = '';
  quizPlanifieId: string | null = null;
  quizPlanifieTitre = '';
  quizPlanifieStatutInitial = '';
  quizPublieConfirmation: { titre: string } | null = null;
  private courseIdBanqueEnAttente: string | null = null;

  processusTables = signal<ProcessusTable[]>([]);

  constructor(
    private readonly catalogue: CoursCatalogueFacade,
    private readonly changeDetectorRef: ChangeDetectorRef,
    private readonly globalContentExport: GlobalContentExportService,
    private readonly courseDetailExport: CourseDetailExportService,
    private readonly coursePdfPreview: CreationCoursPdfPreviewService,
    private readonly courseDocxPreview: CreationCoursDocxPreviewService,
  ) {}

  ngOnDestroy(): void {
    this.outlineHeightObserver?.disconnect();
  }

  @HostListener('window:resize')
  synchroniserHauteurToc(): void {
    const table = this.courseOutlineElement;
    const colonne = this.courseLeftColumnElement;
    if (!table || !colonne || typeof window === 'undefined') return;
    if (window.innerWidth < 1100) {
      table.style.height = '';
      table.style.minHeight = '';
      return;
    }

    const hauteur = Math.ceil(colonne.getBoundingClientRect().height);
    if (!hauteur) return;
    table.style.height = `${hauteur}px`;
    table.style.minHeight = '0';
  }

  exporterContenus(): void {
    if (!this.peutExporter || this.exportEnCours) return;
    this.exportEnCours = true;
    this.erreurExport = '';
    this.globalContentExport
      .export()
      .pipe(
        take(1),
        finalize(() => {
          this.exportEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        error: (error) => {
          this.erreurExport =
            error.error?.detail ??
            error.message ??
            'Impossible de générer le fichier Excel global.';
        },
      });
  }

  exporterDetailQuiz(quiz: Quiz): void {
    const course = this.selectedCourse;
    if (
      !course ||
      course.statut !== 'PUBLIE' ||
      quiz.statut !== 'PUBLIE' ||
      this.exportDetailQuizId
    ) return;
    this.exportDetailQuizId = quiz.id;
    this.erreurExportDetail = '';
    this.courseDetailExport
      .export(course, quiz)
      .pipe(
        take(1),
        finalize(() => {
          this.exportDetailQuizId = null;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        error: (error) => {
          this.erreurExportDetail =
            error.error?.detail ??
            error.message ??
            `Impossible d’exporter les résultats détaillés de « ${quiz.titre} ».`;
        },
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['homeNavigationRequest'] && !changes['homeNavigationRequest'].firstChange) {
      this.retourAccueil();
    }

    const courseId = changes['courseIdBanqueDemandee']?.currentValue;
    if (typeof courseId === 'string' && courseId) {
      this.courseIdBanqueEnAttente = courseId;
      this.ouvrirBanqueQuestionsEnAttente();
    }
  }

  ngOnInit(): void {
    this.chargerCours();
    this.chargerQuizsCours();
  }

  chargerQuizsCours(): void {
    this.quizsCoursEnChargement = true;
    this.erreurChargementQuizsCours = '';
    this.catalogue
      .getQuizStatistics()
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => (this.quizsCoursEnChargement = false)),
      )
      .subscribe({
        next: (statistics) => {
          this.quizCountByCourse = statistics.quizCountByCourse;
          this.questionCountByCourse = statistics.questionCountByCourse;
          this.associatedQuizCountByCourse = statistics.associatedQuizCountByCourse;
          this.quizzesByCourse = statistics.quizzesByCourse;
        },
        error: (error) => {
          this.erreurChargementQuizsCours =
            (error.name === 'TimeoutError' && 'Le chargement des QCM prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de charger les QCM associés aux consignes.';
        },
      });
  }

  nombreQuiz(coursId: string): number {
    return this.quizCountByCourse.get(coursId) ?? 0;
  }

  qcmsDuCoursApercu(): Quiz[] {
    if (!this.selectedCourse) return [];
    return (this.quizzesByCourse.get(this.selectedCourse.id) ?? []).slice(0, 2);
  }

  libelleStatutQuiz(statut: string): string {
    const libelles: Record<string, string> = {
      BROUILLON: 'Brouillon',
      PLANIFIE: 'Planifié',
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return libelles[statut] ?? statut;
  }

  nombreElementsAssocies(coursId: string): number {
    return this.associatedQuizCountByCourse.get(coursId) ?? 0;
  }

  nombreQuestionsCours(coursId: string): number {
    return this.questionCountByCourse.get(coursId) ?? 0;
  }

  ouvrirBanqueQuestionsCours(): void {
    this.ouvrirGestionQuestionsCours('banque');
  }

  ouvrirCreationQuizCours(): void {
    this.ouvrirGestionQuestionsCours('quiz');
  }

  private ouvrirGestionQuestionsCours(mode: 'banque' | 'quiz'): void {
    if (!this.selectedCourse) return;
    this.titreQuizInitial = '';
    this.titreIntroductionQuizInitial = '';
    this.popupCreationQuizOuvert = false;
    this.quizsDuCoursOuverts = true;
    this.modeQuestionsCours = mode;
    this.demarrerCreationQuizInitiale = false;
  }

  ouvrirQuizsCours(cours?: CoursCatalogue): void {
    if (cours) {
      this.selectedCourse = cours;
    }
    if (this.selectedCourse) {
      this.titreQuizInitial = this.nomQuizPourCours(this.selectedCourse.titre);
    }
    this.titreIntroductionQuizInitial = '';
    this.popupCreationQuizOuvert = true;
  }

  ouvrirListeQuizCours(cours: CoursCatalogue): void {
    this.selectedCourse = cours;
    this.titreQuizInitial = '';
    this.titreIntroductionQuizInitial = '';
    this.popupCreationQuizOuvert = false;
    this.quizsDuCoursOuverts = true;
    this.modeQuestionsCours = 'quiz';
    this.demarrerCreationQuizInitiale = false;
  }

  private nomQuizPourCours(titreCours: string): string {
    const nomCours = titreCours
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return `quiz-${nomCours || 'cours'}`;
  }

  annulerCreationQuiz(): void {
    this.popupCreationQuizOuvert = false;
  }

  confirmerCreationQuiz(): void {
    const titre = this.titreQuizInitial.trim();
    if (!titre) return;
    this.popupCreationQuizOuvert = false;
    this.quizsDuCoursOuverts = true;
    this.demarrerCreationQuizInitiale = false;
  }

  fermerQuizsCours(): void {
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.demarrerCreationQuizInitiale = false;
    this.modeQuestionsCours = 'banque';
    this.chargerQuizsCours();
  }

  ouvrirSuiviCours(cours?: CoursCatalogue): void {
    if (cours) this.selectedCourse = cours;
    if (!this.selectedCourse) return;
    this.suiviCoursOuvert = true;
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.audiencePlanificationOuverte = false;
  }

  fermerSuiviCours(): void {
    this.suiviCoursOuvert = false;
  }

  retourAccueil(): void {
    this.selectedCourse = null;
    this.documentActif = null;
    this.documentListeOuverte = true;
    this.moduleActifKey = null;
    this.moduleTocOuvertKey = null;
    this.chargementCouverture = false;
    this.chargementTocDocx = false;
    this.erreurCouverture = '';
    this.couverturePdf = null;
    this.couvertureDocx = null;
    this.couverturePptx = null;
    this.versionCouverture++;
    this.menuActionsOuvert = false;
    this.ajoutObjectifOuvert = false;
    this.suiviCoursOuvert = false;
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.demarrerCreationQuizInitiale = false;
    this.modeQuestionsCours = 'banque';
    this.audiencePlanificationOuverte = false;
    this.quizPublieConfirmation = null;
    this.coursASupprimer = null;
    this.chargerCours();
  }

  chargerCours(): void {
    this.chargement.set(true);
    this.erreurChargement.set('');
    this.catalogue
      .getCourses()
      .pipe(
        timeout({ first: 20_000 }),
        finalize(() => {
          this.chargement.set(false);
          this.ouvrirBanqueQuestionsEnAttente();
        }),
      )
      .subscribe({
        next: (courses) => {
          this.cours.set(courses);
          this.buildProcessusTables(courses);
          if (this.selectedCourse) {
            this.selectedCourse =
              courses.find((course) => course.id === this.selectedCourse?.id) ?? null;
          }
        },
        error: (error) => {
          this.erreurChargement.set(
            error.status === 401 || error.status === 403
              ? 'Votre session ne permet pas de consulter les consignes. Connectez-vous avec un compte autorisé.'
              : error.name === 'TimeoutError'
                ? 'Le serveur met trop de temps à répondre. Réessayez.'
                : error.error?.detail ??
                  'Impossible de charger les consignes depuis la base de données.',
          );
        },
      });
  }

  private ouvrirBanqueQuestionsEnAttente(): void {
    const courseId = this.courseIdBanqueEnAttente;
    if (!courseId || this.chargement() || this.erreurChargement()) return;

    const course = this.cours().find((item) => item.id === courseId);
    if (!course) {
      this.erreurChargement.set(
        'La consigne a été enregistrée, mais elle est introuvable dans le catalogue. Réessayez le chargement.',
      );
      return;
    }

    this.ouvrirCours(course);
    this.ouvrirBanqueQuestionsCours();
    this.courseIdBanqueEnAttente = null;
    this.banqueQuestionsDemandeeConsommee.emit(courseId);
    this.changeDetectorRef.markForCheck();
  }

  private buildProcessusTables(courses: CoursCatalogue[]): void {
    this.processusTables.set(this.catalogue.groupByProcessus(courses));
  }

  toggleProcessusTable(processusId: string): void {
    this.processusTables.update((tables) =>
      tables.map((t) =>
        t.processusId === processusId ? { ...t, isOpen: !t.isOpen } : t,
      ),
    );
  }

  ouvrirCours(cours: CoursCatalogue): void {
    this.versionCouverture++;
    this.selectedCourse = cours;
    this.documentActif = cours.documentsApercu?.[0] ?? null;
    this.documentListeOuverte = true;
    this.moduleActifKey = null;
    this.chargementCouverture = false;
    this.erreurCouverture = '';
    this.couverturePdf = null;
    this.menuActionsOuvert = false;
    this.ajoutObjectifOuvert = false;
    this.erreurAction = '';
    const premierModule = this.modulesPourDocument(cours, this.documentActif)[0];
    if (premierModule) {
      this.moduleActifKey = this.cleModule(premierModule, 0);
      this.moduleTocOuvertKey = this.moduleActifKey;
    }

    if (
      this.documentActif?.format === 'pdf' ||
      this.documentActif?.format === 'docx' ||
      this.documentActif?.format === 'pptx'
    ) {
      this.chargerCouvertureDocument(this.documentActif);
    }
    if (cours.documentsApercu?.some((document) => document.format === 'xlsx')) {
      this.chargerTocExcel(cours);
    }
    if (cours.documentsApercu?.some((document) => document.format === 'pptx')) {
      this.chargerTocPowerPoint(cours);
    }
  }

  private chargerCouvertureDocument(document: DocumentApercu): void {
    const course = this.selectedCourse;
    if (!course || !['pdf', 'docx', 'pptx'].includes(document.format)) return;

    const version = ++this.versionCouverture;
    this.couverturePdf = null;
    this.couvertureDocx = null;
    this.couverturePptx = null;
    this.chargementCouverture = true;
    this.erreurCouverture = '';
    this.catalogue
      .getCoursePreviewDocument(course.id, document)
      .pipe(take(1))
      .subscribe({
        next: (blob) => {
          if (version !== this.versionCouverture) return;
          if (document.format === 'pptx') {
            void blob
              .arrayBuffer()
              .then((content) => {
                if (version !== this.versionCouverture || this.documentActif?.key !== document.key) return;
                this.couverturePptx = content;
                this.changeDetectorRef.markForCheck();
              })
              .catch((error: unknown) => {
                if (version !== this.versionCouverture) return;
                this.erreurCouverture =
                  error instanceof Error ? error.message : 'Impossible de charger la première diapositive.';
                this.chargementCouverture = false;
                this.changeDetectorRef.markForCheck();
              });
            return;
          }
          const file = new File([blob], document.nom, {
            type:
              blob.type ||
              (document.format === 'pdf'
                ? 'application/pdf'
                : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
          });
          if (document.format === 'docx') {
            this.couvertureDocx = file;
            this.chargerTocDocxSiNecessaire(course, document, file);
            this.changeDetectorRef.markForCheck();
            return;
          }
          void this.coursePdfPreview
            .genererApercuPage(file, 1)
            .then(({ image }) => {
              if (version !== this.versionCouverture || this.documentActif?.key !== document.key) return;
              this.couverturePdf = image;
              this.chargementCouverture = false;
              this.changeDetectorRef.markForCheck();
            })
            .catch((error: unknown) => {
              if (version !== this.versionCouverture) return;
              this.erreurCouverture =
                error instanceof Error ? error.message : 'Impossible de générer la couverture PDF.';
              this.chargementCouverture = false;
              this.changeDetectorRef.markForCheck();
            });
        },
        error: (error: unknown) => {
          if (version !== this.versionCouverture) return;
          this.erreurCouverture =
            error instanceof Error ? error.message : 'Impossible de charger la couverture PDF.';
          this.chargementCouverture = false;
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  private chargerTocExcel(cours: CoursCatalogue): void {
    this.catalogue.getExcelTocSupplement(cours).pipe(take(1)).subscribe({
      next: (modulesExcel) => {
        if (this.selectedCourse?.id !== cours.id || !modulesExcel.length) return;
        const modulesExistants = cours.modules ?? [];
        const modulesAjoutes = modulesExcel.filter(
          (excel) =>
            !modulesExistants.some(
              (existant) =>
                existant.documentId === excel.documentId &&
                existant.titre === excel.titre &&
                existant.items.length === excel.items.length &&
                existant.items.every((item, index) => item === excel.items[index]),
            ),
        );
        if (!modulesAjoutes.length) return;
        const modules = [...modulesExistants, ...modulesAjoutes];
        const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);
        const documentsApercu = (cours.documentsApercu ?? []).map((document) =>
          document.format === 'xlsx'
            ? {
                ...document,
                nombreElements:
                  modulesAjoutes
                    .filter(
                      (module) =>
                        (module.documentId && module.documentId === document.id) ||
                        (document.legacy && module.documentFormat === document.format),
                    )
                    .reduce((total, module) => total + module.items.length, 0) ||
                  document.nombreElements,
              }
            : document,
        );
        const courseMisAJour = {
          ...cours,
          modules,
          documentsApercu,
          duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
        };
        this.selectedCourse = courseMisAJour;
        this.cours.update((items) =>
          items.map((item) => (item.id === cours.id ? courseMisAJour : item)),
        );
        if (this.documentActif?.format === 'xlsx' && !this.moduleActifKey) {
          const premierModuleExcel = this.modulesPourDocument(courseMisAJour, this.documentActif)[0];
          if (premierModuleExcel) this.moduleActifKey = this.cleModule(premierModuleExcel, 0);
        }
      },
      error: (error: unknown) => {
        if (this.selectedCourse?.id !== cours.id) return;
        this.erreurAction =
          error instanceof Error
            ? `Impossible de charger la table des matières Excel : ${error.message}`
            : 'Impossible de charger la table des matières Excel.';
      },
    });
  }

  private chargerTocPowerPoint(cours: CoursCatalogue): void {
    this.catalogue.getPowerPointTocSupplement(cours).pipe(take(1)).subscribe({
      next: (modulesPowerPoint) => {
        if (this.selectedCourse?.id !== cours.id || !modulesPowerPoint.length) return;
        const modulesExistants = cours.modules ?? [];
        const modulesAjoutes = modulesPowerPoint.filter(
          (powerPoint) =>
            !modulesExistants.some(
              (existant) =>
                existant.documentId === powerPoint.documentId &&
                existant.titre === powerPoint.titre &&
                existant.items.length === powerPoint.items.length &&
                existant.items.every((item, index) => item === powerPoint.items[index]),
            ),
        );
        if (!modulesAjoutes.length) return;
        const modules = [...modulesExistants, ...modulesAjoutes];
        const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);
        const documentsApercu = (cours.documentsApercu ?? []).map((document) =>
          document.format === 'pptx'
            ? {
                ...document,
                nombreElements:
                  modulesAjoutes
                    .filter(
                      (module) =>
                        (module.documentId && module.documentId === document.id) ||
                        (document.legacy && module.documentFormat === document.format),
                    )
                    .reduce((total, module) => total + module.items.length, 0) ||
                  document.nombreElements,
              }
            : document,
        );
        const courseMisAJour = {
          ...cours,
          modules,
          documentsApercu,
          duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
        };
        this.selectedCourse = courseMisAJour;
        this.cours.update((items) =>
          items.map((item) => (item.id === cours.id ? courseMisAJour : item)),
        );
        if (this.documentActif?.format === 'pptx' && !this.moduleActifKey) {
          const premierModulePowerPoint = this.modulesPourDocument(
            courseMisAJour,
            this.documentActif,
          )[0];
          if (premierModulePowerPoint) {
            this.moduleActifKey = this.cleModule(premierModulePowerPoint, 0);
          }
        }
      },
      error: (error: unknown) => {
        if (this.selectedCourse?.id !== cours.id) return;
        this.erreurAction =
          error instanceof Error
            ? `Impossible de charger la table des matières PowerPoint : ${error.message}`
            : 'Impossible de charger la table des matières PowerPoint.';
      },
    });
  }

  activerModule(module: ModuleApercu): void {
    const index = this.modulesDuDocumentActif().indexOf(module);
    const key = this.cleModule(module, Math.max(index, 0));
    this.moduleActifKey = key;
    this.moduleTocOuvertKey = this.moduleTocOuvertKey === key ? null : key;
    this.scrollModuleActif();
  }

  private modulesPourDocument(
    course: CoursCatalogue,
    document: DocumentApercu | null,
  ): ModuleApercu[] {
    if (!document) return course.modules ?? [];
    const extractedKey = this.cleTocDocx(course.id, document.key);
    const modulesDocxExtraits = this.modulesDocxExtraits.get(extractedKey);
    if (modulesDocxExtraits) return modulesDocxExtraits;

    const modules = course.modules ?? [];
    if (!document.id) {
      return modules.filter(
        (module) => module.documentFormat === document.format && !module.documentId,
      );
    }

    const modulesAssocies = modules.filter((module) => module.documentId === document.id);
    if (modulesAssocies.length) return modulesAssocies;

    const documentsDuFormat = (course.documentsApercu ?? []).filter(
      (item) => item.format === document.format,
    );
    if (documentsDuFormat.length === 1) {
      const modulesDuFormat = modules.filter(
        (module) =>
          !module.documentId &&
          (module.documentFormat === document.format ||
            (!module.documentFormat && (course.documentsApercu?.length ?? 0) === 1)),
      );
      if (modulesDuFormat.length) return modulesDuFormat;
    }

    if (
      document.format === 'docx' &&
      course.documentsApercu?.length === 1 &&
      course.sourceModules?.length
    ) {
      return course.sourceModules.map((module, index) => {
        const items = module.lecons.flatMap((lecon) => this.titresLeconsImportees(lecon));
        return {
          key: `${document.key}:source:${module.id ?? module.ordre ?? index + 1}`,
          document: document.nom,
          documentId: document.id,
          documentFormat: 'docx',
          ordre: module.ordre,
          pageDebut: module.page_pdf ?? undefined,
          pageFin: module.page_pdf_fin ?? undefined,
          titre: module.titre,
          duree: `${items.length} leçon${items.length === 1 ? '' : 's'}`,
          items,
        };
      });
    }
    return [];
  }

  cleModule(module: ModuleApercu, index = 0): string {
    return module.key ?? `${module.documentId ?? module.documentFormat ?? 'module'}:${module.ordre ?? index}`;
  }

  moduleActif(): ModuleApercu | null {
    if (!this.selectedCourse) return null;
    return (
      this.modulesPourDocument(this.selectedCourse, this.documentActif).find(
        (module, index) => this.cleModule(module, index) === this.moduleActifKey,
      ) ?? null
    );
  }

  modulesDuDocumentActif(): ModuleApercu[] {
    return this.selectedCourse
      ? this.modulesPourDocument(this.selectedCourse, this.documentActif)
      : [];
  }

  ouvrirDocument(document: DocumentApercu): void {
    if (!this.selectedCourse) return;
    this.documentActif = document;
    this.documentListeOuverte = false;
    this.chargementTocDocx = false;
    this.versionCouverture++;
    this.couverturePdf = null;
    this.couvertureDocx = null;
    this.couverturePptx = null;
    this.chargementCouverture = false;
    this.erreurCouverture = '';
    const premierModule = this.modulesPourDocument(this.selectedCourse, document)[0];
    this.moduleActifKey = premierModule ? this.cleModule(premierModule, 0) : null;
    this.moduleTocOuvertKey = this.moduleActifKey;
    if (document.format === 'pdf' || document.format === 'docx' || document.format === 'pptx') {
      this.chargerCouvertureDocument(document);
    }
    if (document.format === 'xlsx') this.chargerTocExcel(this.selectedCourse);
    if (document.format === 'pptx') this.chargerTocPowerPoint(this.selectedCourse);
    this.scrollModuleActif();
  }

  revenirListeDocuments(): void {
    this.documentListeOuverte = true;
  }

  extensionDocument(document: DocumentApercu): string {
    return document.nom.split('.').pop()?.toUpperCase() || document.format.toUpperCase();
  }

  recevoirEtatCouverture(etat: { loading: boolean; error: string }): void {
    if (this.documentActif?.format !== 'docx' && this.documentActif?.format !== 'pptx') return;
    this.chargementCouverture = etat.loading;
    this.erreurCouverture = etat.error;
    this.changeDetectorRef.markForCheck();
  }

  reessayerCouvertureDocument(): void {
    if (
      this.documentActif?.format === 'pdf' ||
      this.documentActif?.format === 'docx' ||
      this.documentActif?.format === 'pptx'
    ) {
      this.chargerCouvertureDocument(this.documentActif);
    }
  }

  nombreTotalLecons(): number {
    return (this.selectedCourse?.modules ?? []).reduce(
      (total, module) => total + module.items.length,
      0,
    );
  }

  nombreElementsDocumentActif(): number {
    return this.modulesDuDocumentActif().reduce(
      (total, module) => total + module.items.length,
      0,
    );
  }

  compterElementsDocument(document: DocumentApercu): number | null {
    if (document.nombreElements !== undefined) return document.nombreElements;
    if (!this.selectedCourse) return null;
    const modules = this.modulesPourDocument(this.selectedCourse, document);
    if (!modules.length) return null;
    return modules.reduce(
      (total, module) => total + module.items.length,
      0,
    );
  }

  libelleElementsDocument(document: DocumentApercu): string {
    const nombre = this.compterElementsDocument(document);
    if (nombre === null) return 'Contenus indisponibles';
    return `${nombre} contenu${nombre === 1 ? '' : 's'}`;
  }

  private chargerTocDocxSiNecessaire(
    course: CoursCatalogue,
    document: DocumentApercu,
    file: File,
  ): void {
    if (document.format !== 'docx' || this.modulesPourDocument(course, document).length) return;
    const key = this.cleTocDocx(course.id, document.key);
    if (this.extractionsDocxEnCours.has(key)) return;

    this.extractionsDocxEnCours.add(key);
    if (this.selectedCourse?.id === course.id && this.documentActif?.key === document.key) {
      this.chargementTocDocx = true;
      this.erreurAction = '';
    }

    this.courseDocxPreview.preparerApercu(
      file,
      (preview) => {
        this.extractionsDocxEnCours.delete(key);
        const modules = preview.planPdfExtrait.map((module, index): ModuleApercu => {
          const items = module.lecons.flatMap((lecon) => this.titresLeconDocx(lecon));
          return {
            document: document.nom,
            documentId: document.id,
            documentFormat: document.format,
            key: `${document.key}:docx:${module.code || index + 1}`,
            ordre: index + 1,
            pageDebut: module.pagePdf,
            pageFin: module.pagePdfFin,
            titre: module.titre,
            duree: `${items.length} leçon${items.length === 1 ? '' : 's'}`,
            items,
          };
        });
        if (!modules.length) {
          this.signalerErreurTocDocx(course, document, 'Aucun contenu exploitable n’a été trouvé.');
          return;
        }

        this.modulesDocxExtraits.set(key, modules);
        const nombreElements = modules.reduce((total, module) => total + module.items.length, 0);
        const courseCourant =
          this.selectedCourse?.id === course.id
            ? this.selectedCourse
            : this.cours().find((item) => item.id === course.id) ?? course;
        const documentsApercu = (courseCourant.documentsApercu ?? []).map((item) =>
          item.key === document.key ? { ...item, nombreElements } : item,
        );
        const courseMisAJour = { ...courseCourant, documentsApercu };
        this.cours.update((items) =>
          items.map((item) => (item.id === course.id ? courseMisAJour : item)),
        );
        if (this.selectedCourse?.id === course.id) {
          this.selectedCourse = courseMisAJour;
          if (this.documentActif?.key === document.key) {
            this.documentActif =
              documentsApercu.find((item) => item.key === document.key) ?? document;
            this.moduleActifKey = modules.length ? this.cleModule(modules[0], 0) : null;
            this.moduleTocOuvertKey = this.moduleActifKey;
            this.chargementTocDocx = false;
          }
        }
        this.changeDetectorRef.markForCheck();
      },
      (message) => {
        this.signalerErreurTocDocx(course, document, message);
      },
    );
  }

  private signalerErreurTocDocx(
    course: CoursCatalogue,
    document: DocumentApercu,
    message: string,
  ): void {
    this.extractionsDocxEnCours.delete(this.cleTocDocx(course.id, document.key));
    if (this.selectedCourse?.id === course.id && this.documentActif?.key === document.key) {
      this.chargementTocDocx = false;
      this.erreurAction = `Impossible de charger la table des matières DOCX : ${message}`;
    }
    this.changeDetectorRef.markForCheck();
  }

  private cleTocDocx(courseId: string, documentKey: string): string {
    return `${courseId}:${documentKey}`;
  }

  private titresLeconDocx(lecon: LeconCours): string[] {
    return [
      lecon.titre,
      ...(lecon.sousChapitres ?? []).flatMap((sousChapitre) =>
        this.titresLeconDocx(sousChapitre),
      ),
    ];
  }

  private titresLeconsImportees(lecon: CourseLessonCreate): string[] {
    return [
      lecon.titre,
      ...(lecon.sous_chapitres ?? []).flatMap((sousChapitre) =>
        this.titresLeconsImportees(sousChapitre),
      ),
    ];
  }

  private scrollModuleActif(): void {
    const actif = this.moduleActifKey;
    if (!actif) return;
    queueMicrotask(() => {
      const ligne = this.moduleRows?.find(
        (row) => row.nativeElement.dataset['moduleKey'] === actif,
      );
      ligne?.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  basculerMenuActions(event: MouseEvent): void {
    event.stopPropagation();
    this.menuActionsOuvert = !this.menuActionsOuvert;
  }

  @HostListener('document:click', ['$event'])
  fermerMenuActionsExterieur(event: MouseEvent): void {
    if (
      typeof Element !== 'undefined' &&
      event.target instanceof Element &&
      event.target.closest('[data-course-actions-menu]')
    ) {
      return;
    }
    this.menuActionsOuvert = false;
  }

  @HostListener('document:keydown.escape')
  fermerMenuActionsEchap(): void {
    this.menuActionsOuvert = false;
  }

  ouvrirAjoutObjectif(): void {
    this.ajoutObjectifOuvert = true;
    this.objectifNouveau = '';
  }

  annulerAjoutObjectif(): void {
    this.ajoutObjectifOuvert = false;
    this.objectifNouveau = '';
  }

  ajouterObjectif(): void {
    const course = this.selectedCourse;
    const objectif = this.objectifNouveau.trim();
    if (!course || !objectif || this.sauvegardeObjectifEnCours) return;
    const objectifs = [...(course.objectifs ?? []), objectif];
    this.sauvegardeObjectifEnCours = true;
    this.erreurAction = '';
    this.catalogue
      .updateCourseObjectives(course.id, objectifs.join('\n'))
      .pipe(
        take(1),
        finalize(() => {
          this.sauvegardeObjectifEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: () => {
          const courseMisAJour = { ...course, objectifs };
          this.selectedCourse = courseMisAJour;
          this.cours.update((items) =>
            items.map((item) => (item.id === course.id ? courseMisAJour : item)),
          );
          this.annulerAjoutObjectif();
        },
        error: (error: unknown) => {
          this.erreurAction =
            error instanceof Error
              ? `Impossible d’enregistrer la description : ${error.message}`
              : 'Impossible d’enregistrer la description.';
        },
      });
  }

  compterModules(course: CoursCatalogue): number {
    return course.modules?.length ?? 0;
  }

  reessayerTableDesMatieresDocument(): void {
    if (!this.selectedCourse) return;
    this.erreurAction = '';
    if (this.documentActif?.format === 'docx') {
      this.chargerCouvertureDocument(this.documentActif);
    }
    if (this.documentActif?.format === 'xlsx') this.chargerTocExcel(this.selectedCourse);
    if (this.documentActif?.format === 'pptx') this.chargerTocPowerPoint(this.selectedCourse);
  }

  ouvrirPlanificationCours(quiz?: Quiz): void {
    const cours = this.selectedCourse;
    if (
      !cours ||
      cours.statut === 'ARCHIVE' ||
      (!quiz && cours.statut === 'PUBLIE')
    )
      return;
    if (quiz && quiz.cours_id !== cours.id) return;
    this.audienceCours = {
      assignedUserIds: [...(cours.assignationIds ?? [])],
      assignedGroupIds: [...(cours.assignationGroupeIds ?? [])],
      allUsers: cours.assignerTousUtilisateurs ?? false,
      excludedUserIds: [...(cours.assignationExclueIds ?? [])],
    };
    this.erreurAudiencePlanification = '';
    this.quizPlanifieId = quiz?.id ?? null;
    this.quizPlanifieTitre = quiz?.titre ?? '';
    this.quizPlanifieStatutInitial = quiz?.statut ?? '';
    this.datePublicationCours = this.versDateSeuleLocale(
      quiz ? quiz.date_publication_prevue : cours.datePublicationPrevue,
    );
    this.dateFinAccesCours = this.versDateSeuleLocale(cours.dateFinAcces);
    this.dateFinPublicationQuiz = this.versDateFinPublicationLocale(
      quiz?.date_fin_publication ?? null,
    );
    this.audiencePlanificationOuverte = true;
  }

  get peutConfirmerAudienceCours(): boolean {
    const audienceSelectionnee =
      this.audienceCours.allUsers ||
      this.audienceCours.assignedUserIds.length > 0 ||
      this.audienceCours.assignedGroupIds.length > 0;
    return (
      !this.sauvegardeAudienceEnCours &&
      Boolean(this.datePublicationCours) &&
      audienceSelectionnee
    );
  }

  confirmerAudienceCours(): void {
    const cours = this.selectedCourse;
    if (!cours || this.sauvegardeAudienceEnCours) return;
    if (!this.datePublicationCours) {
      this.erreurAudiencePlanification = 'Choisissez une date de début avant de planifier.';
      return;
    }
    if (
      !this.audienceCours.allUsers &&
      !this.audienceCours.assignedUserIds.length &&
      !this.audienceCours.assignedGroupIds.length
    ) {
      this.erreurAudiencePlanification = 'Sélectionnez au moins un utilisateur ou un groupe.';
      return;
    }
    const datePublication = this.datePublicationCours
      ? this.convertirDatePublicationLocale(this.datePublicationCours)
      : null;
    if (this.datePublicationCours && !datePublication) {
      this.erreurAudiencePlanification = 'La date de début doit être aujourd’hui ou une date future.';
      return;
    }
    if (
      !this.quizPlanifieId &&
      this.dateFinAccesCours &&
      (this.dateFinAccesCours < (this.datePublicationCours || this.dateLocaleActuelle) ||
        !this.convertirDateFinLocale(this.dateFinAccesCours))
    ) {
      this.erreurAudiencePlanification =
        'La date de fin doit être égale ou postérieure à la date de début.';
      return;
    }
    if (
      this.quizPlanifieId &&
      this.dateFinPublicationQuiz &&
      (this.dateFinPublicationQuiz <
        (this.datePublicationCours || this.dateLocaleActuelle) ||
        !this.convertirDateFinLocale(this.dateFinPublicationQuiz))
    ) {
      this.erreurAudiencePlanification =
        'La date de fin de publication doit être égale ou postérieure à la date de début.';
      return;
    }
    const dateFinAcces = !this.quizPlanifieId && this.dateFinAccesCours
      ? this.convertirDateFinLocale(this.dateFinAccesCours)
      : null;
    const dateFinPublicationQuiz = this.quizPlanifieId && this.dateFinPublicationQuiz
      ? this.convertirDateFinLocale(this.dateFinPublicationQuiz)
      : null;

    this.sauvegardeAudienceEnCours = true;
    this.erreurAudiencePlanification = '';
    if (this.quizPlanifieId) {
      const quizId = this.quizPlanifieId;
      const quizTitre = this.quizPlanifieTitre;
      const quizDejaPublie = this.quizPlanifieStatutInitial === 'PUBLIE';
      const publierMaintenant =
        !quizDejaPublie && this.datePublicationCours === this.dateLocaleActuelle;
      const enregistrerPlanification = this.catalogue.updateQuizSchedule(
        quizId,
        publierMaintenant ? null : (datePublication?.toISOString() ?? null),
        this.audienceCours,
        dateFinPublicationQuiz?.toISOString() ?? null,
      );
      const enregistrerEtPublier = publierMaintenant
        ? enregistrerPlanification.pipe(switchMap(() => this.catalogue.publishQuiz(quizId)))
        : enregistrerPlanification;
      enregistrerEtPublier
        .pipe(
          take(1),
          finalize(() => {
            this.sauvegardeAudienceEnCours = false;
            this.changeDetectorRef.markForCheck();
          }),
        )
        .subscribe({
          next: (quiz) => {
            if (!quizDejaPublie && quiz.statut === 'PUBLIE') {
              this.quizPublieConfirmation = { titre: quizTitre };
            }
            this.audiencePlanificationOuverte = false;
            this.quizPlanifieId = null;
            this.quizPlanifieTitre = '';
            this.quizPlanifieStatutInitial = '';
            this.quizPage?.chargerQuiz();
            this.chargerQuizsCours();
          },
          error: (error) => {
            this.erreurAudiencePlanification =
              error.error?.detail ?? 'Impossible d’enregistrer la planification du QCM.';
          },
        });
      return;
    }

    this.catalogue
      .updateCourseSchedule(cours.id, {
        date_publication_prevue: datePublication?.toISOString() ?? null,
        date_fin_acces: dateFinAcces?.toISOString() ?? null,
        modules: cours.courseModules.map((module) => ({
          id: module.id,
          date_ouverture: module.date_ouverture ?? null,
        })),
        assignation_ids: this.audienceCours.assignedUserIds,
        assignation_groupe_ids: this.audienceCours.assignedGroupIds,
        assigner_tous_utilisateurs: this.audienceCours.allUsers,
        assignation_exclue_ids: this.audienceCours.excludedUserIds,
      })
      .pipe(
        take(1),
        finalize(() => {
          this.sauvegardeAudienceEnCours = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (course) => {
          const updatedCourse = {
            ...cours,
            statut: course.statut,
            datePublicationPrevue: course.date_publication_prevue ?? null,
            dateFinAcces: course.date_fin_acces ?? null,
            assignationGroupeIds: course.assignation_groupe_ids ?? [],
            assignerTousUtilisateurs: course.assigner_tous_utilisateurs ?? false,
            assignationExclueIds: course.assignation_exclue_ids ?? [],
            assignationIds:
              course.assignation_utilisateur_ids?.length ||
              course.assignation_groupe_ids?.length ||
              course.assigner_tous_utilisateurs
                ? course.assignation_utilisateur_ids ?? []
                : course.assignations?.map((assignee) => assignee.id) ?? [],
            assignationNom:
              course.assignations?.map((assignee) => assignee.nom).join(', ') ?? '',
            assignationMatricule:
              course.assignations
                ?.map((assignee) => assignee.matricule)
                .filter(Boolean)
                .join(', ') ?? '',
            assignations: course.assignations ?? [],
          };
          this.selectedCourse = updatedCourse;
          this.cours.update((items) =>
            items.map((item) => (item.id === course.id ? updatedCourse : item)),
          );
          this.buildProcessusTables(this.cours());
          this.audiencePlanificationOuverte = false;
          this.quizPlanifieId = null;
          this.quizPlanifieTitre = '';
          this.quizPage?.chargerQuiz();
          this.chargerQuizsCours();
        },
        error: (error) => {
          this.erreurAudiencePlanification =
            error.error?.detail ?? 'Impossible d’enregistrer les personnes assignées aux consignes.';
        },
      });
  }

  fermerAudienceCours(): void {
    if (this.sauvegardeAudienceEnCours) return;
    this.audiencePlanificationOuverte = false;
    this.erreurAudiencePlanification = '';
    this.quizPlanifieId = null;
    this.quizPlanifieTitre = '';
    this.quizPlanifieStatutInitial = '';
    this.dateFinPublicationQuiz = '';
  }

  fermerConfirmationPublicationQuiz(): void {
    this.quizPublieConfirmation = null;
  }

  get dateLocaleActuelle(): string {
    return this.versDateSeuleLocale(new Date());
  }

  private versDateSeuleLocale(date: Date | string | null | undefined): string {
    if (!date) return '';
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)) {
      return date.slice(0, 10);
    }
    const parsed = date instanceof Date ? date : new Date(date);
    if (!Number.isFinite(parsed.getTime())) return '';
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private convertirDatePublicationLocale(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (this.versDateSeuleLocale(date) !== value) return null;
    const today = this.dateLocaleActuelle;
    if (value < today) return null;
    if (value === today) date.setTime(Date.now() + 60_000);
    return date;
  }

  private convertirDateFinLocale(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (this.versDateSeuleLocale(date) !== value) return null;
    date.setDate(date.getDate() + 1);
    date.setHours(6, 0, 0, 0);
    return date;
  }

  private versDateFinPublicationLocale(value: Date | string | null | undefined): string {
    if (!value) return '';
    const date = value instanceof Date ? new Date(value) : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    if (
      date.getHours() === 6 &&
      date.getMinutes() === 0 &&
      date.getSeconds() === 0 &&
      date.getMilliseconds() === 0
    ) {
      date.setDate(date.getDate() - 1);
    }
    return this.versDateSeuleLocale(date);
  }

  private audienceParDefaut(): QuizAudienceSettings {
    return {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };
  }

  demanderSuppression(cours: CoursCatalogue): void {
    this.coursASupprimer = cours;
    this.erreurAction = '';
  }

  annulerSuppression(): void {
    if (this.suppressionEnCours) return;
    this.coursASupprimer = null;
    this.erreurAction = '';
  }

  confirmerSuppression(): void {
    const cours = this.coursASupprimer;
    if (!cours || this.suppressionEnCours) return;
    this.suppressionEnCours = true;
    this.erreurAction = '';
    this.catalogue.delete(cours.id).pipe(
      timeout({ first: 20_000 }),
      take(1),
      finalize(() => {
        this.suppressionEnCours = false;
        this.changeDetectorRef.markForCheck();
      }),
    ).subscribe({
      next: () => {
        this.cours.update((items) => items.filter((item) => item.id !== cours.id));
        this.buildProcessusTables(this.cours());
        this.selectedCourse = null;
        this.coursASupprimer = null;
        this.changeDetectorRef.markForCheck();
      },
      error: (error) => {
        this.erreurAction =
          error.name === 'TimeoutError'
            ? 'La suppression prend trop de temps. Vérifiez la connexion puis réessayez.'
            : error.error?.detail ??
              (error.status === 409
                ? 'Cette consigne est encore utilisée par un QCM ou une autre donnée.'
                : 'Impossible de supprimer cette consigne. Réessayez plus tard.');
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  fermerDetail(): void {
    this.audiencePlanificationOuverte = false;
    this.selectedCourse = null;
  }

  libelleStatut(statut: string): string {
    const statutsApi: Record<string, string> = {
      BROUILLON: 'Brouillon',
      SOUMIS_N1: 'Soumis N1',
      VALIDE_N1: 'Validé',
      REJETE_N1: 'Rejeté N1',
      MODIFICATION_DEMANDEE: 'Correction requise',
      CORRECTION_REQUISE: 'Correction requise',
      SOUMIS_N2: 'Soumis N2',
      VALIDE_N2: 'Validé',
      REJETE_N2: 'Rejeté N2',
      PLANIFIE: 'Publication programmée',
      PUBLIE: 'Publié',
      ARCHIVE: 'Archivé',
    };
    return statutsApi[statut] ?? LIBELLES_STATUT[statut as keyof typeof LIBELLES_STATUT] ?? statut;
  }

  getStatutClass(statut: string): string {
    switch (statut) {
      case 'PUBLIE':
        return 'bg-[#C9F0D2] text-[#1E1E1E]';
      case 'PLANIFIE':
        return 'bg-[#EAF1FF] text-[#315A98]';
      case 'VALIDE_N1':
      case 'VALIDE_N2':
        return 'bg-[#CFF4D5] text-[#1E1E1E]';
      case 'SOUMIS_N1':
      case 'SOUMIS_N2':
        return 'bg-[#FFF3CD] text-[#1E1E1E]';
      case 'CORRECTION_REQUISE':
      case 'MODIFICATION_DEMANDEE':
        return 'bg-[#FDE2E2] text-[#C0392B]';
      case 'REJETE_N1':
      case 'REJETE_N2':
        return 'bg-[#FDE2E2] text-[#C0392B]';
      case 'ARCHIVE':
        return 'bg-[#E8E8E8] text-[#1E1E1E]/60';
      default:
        return 'bg-[#EFF4F0] text-[#1E1E1E]';
    }
  }
}
