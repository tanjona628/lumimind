import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  ViewChild,
  SimpleChanges,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, switchMap, take, timeout } from 'rxjs';

import { QuizPage } from '../quiz/quiz.page';
import { Quiz, QuizAudienceSettings } from '../../../services/api/api.services';
import { QuizAudienceSelectorComponent } from '../quiz/editor/quiz-audience-selector.component';
import { CourseTrackingPage } from './course-tracking.page';
import { CoursCatalogue, CoursCatalogueFacade, ProcessusTable } from './cours-catalogue.facade';
import { LIBELLES_STATUT } from './data/cours-apercu';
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
    CourseTrackingPage,
  ],
  templateUrl: './cours.page.html',
})
export class CoursPage implements OnInit, OnChanges {
  @Input() courseIdBanqueDemandee: string | null = null;
  @Input() homeNavigationRequest = 0;
  @Input() peutExporter = false;
  @Output() creationDemandee = new EventEmitter<void>();
  @Output() coursContinue = new EventEmitter<string>();
  @Output() banqueQuestionsDemandeeConsommee = new EventEmitter<string>();
  @ViewChild(QuizPage) quizPage?: QuizPage;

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
  ) {}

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
    this.suiviCoursOuvert = false;
    this.quizsDuCoursOuverts = false;
    this.popupCreationQuizOuvert = false;
    this.demarrerCreationQuizInitiale = false;
    this.modeQuestionsCours = 'banque';
    this.audiencePlanificationOuverte = false;
    this.quizPublieConfirmation = null;
    this.coursASupprimer = null;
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
    this.selectedCourse = cours;
    this.erreurAction = '';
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

  confirmerAudienceCours(): void {
    const cours = this.selectedCourse;
    if (!cours || this.sauvegardeAudienceEnCours) return;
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
      VALIDE_N1: 'Validé N1',
      REJETE_N1: 'Rejeté N1',
      MODIFICATION_DEMANDEE: 'Correction requise',
      CORRECTION_REQUISE: 'Correction requise',
      SOUMIS_N2: 'Soumis N2',
      VALIDE_N2: 'Validé N2',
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
