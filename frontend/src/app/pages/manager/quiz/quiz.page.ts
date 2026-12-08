import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EMPTY, catchError, concatMap, finalize, from, take, tap, timeout } from 'rxjs';
import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
  ParametrageOption,
  Quiz,
  QuizGenerationRequest,
  QuizEditorSettings,
} from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { QuizFacade } from './quiz.facade';
import { QuizEditorComponent, QuizEditorAction } from './editor/quiz-editor.component';
import { QuizPreviewComponent } from './quiz-preview.component';
import { CreationProgressComponent } from '../components/creation-progress/creation-progress.component';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog.component';

interface QuestionBanqueEntry {
  key: string;
  question: AssessmentQuestionDraft;
  moduleTitle?: string;
}

interface RetourSelectionApresCreation {
  quizId: string | null;
  settings: QuizEditorSettings;
  editionTitre: boolean;
  creationQuizCoursOuverte: boolean;
  quizCreationModuleId: string | null;
  questionsSelectionnees: Map<string, AssessmentQuestionDraft>;
  questionNouvelle: AssessmentQuestionDraft | null;
}

const TYPES_QUESTION_SUPPORTES: AssessmentQuestionType[] = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'VISUAL_IDENTIFICATION',
  'FORM',
  'TRUE_FALSE',
  'FILL_IN_THE_BLANK',
  'SHORT_TEXT',
  'LONG_TEXT',
  'NUMERIC',
  'RATING',
  'NPS',
  'DATE',
  'DROPDOWN',
  'RANKING',
  'MATRIX',
];

@Component({
  selector: 'app-manager-quiz',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    QuizEditorComponent,
    QuizPreviewComponent,
    CreationProgressComponent,
    ConfirmationDialogComponent,
  ],
  templateUrl: './quiz.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .qa-grid {
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      }

      .chip {
        transition: all 180ms ease;
      }

      .chip.is-active {
        background: linear-gradient(180deg, rgba(175, 236, 200, 0.48), rgba(175, 236, 200, 0.2));
        border-color: rgba(117, 180, 134, 0.9);
        color: #1e1e1e;
        box-shadow: 0 10px 22px -18px rgba(45, 122, 82, 0.52);
      }

      .quiz-card {
        transition:
          transform 180ms ease,
          box-shadow 180ms ease,
          border-color 180ms ease;
      }

      .quiz-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 20px 34px -24px rgba(30, 30, 30, 0.32);
        border-color: rgba(146, 196, 164, 0.9);
      }
    `,
  ],
})
export class QuizPage implements OnChanges {
  @Output() retourCours = new EventEmitter<void>();
  @Output() quizsModifies = new EventEmitter<void>();
  @Output() planificationQuizDemandee = new EventEmitter<Quiz>();
  @Output() exportDetailQcmDemandee = new EventEmitter<Quiz>();
  @Output() demandeCreationQuizDepuisBanque = new EventEmitter<void>();
  @Output() banqueQuestionsDemandee = new EventEmitter<void>();
  @Input() coursContextuelId: string | null = null;
  @Input() coursContextuelTitre: string | null = null;
  @Input() coursModules: CourseModule[] = [];
  @Input() banqueQuestionsParModule = true;
  @Input() modePage: 'banque' | 'quiz' = 'banque';
  @Input() peutExporterDetailQcm = false;
  @Input() exportDetailQcmId: string | null = null;
  @Input() erreurExportDetail = '';
  @Input() demarrerCreationQuizInitiale = false;
  @Input() titreQuizInitial = '';
  @Input() titreIntroductionQuizInitial = '';
  private readonly changeDetector: ChangeDetectorRef;
  @ViewChild(QuizEditorComponent) private quizEditor?: QuizEditorComponent;

  constructor(
    private readonly quizFacade: QuizFacade,
    private readonly questionEditor: AssessmentQuestionEditorService,
    changeDetector: ChangeDetectorRef,
  ) {
    this.changeDetector = changeDetector;
    this.quizFacade.getCourses().subscribe({
      next: (courses) => (this.cours = courses),
      error: () => (this.erreurChargement = 'Impossible de charger les consignes.'),
    });
    this.quizFacade.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      error: () => (this.erreurChargement = 'Impossible de charger les catégories.'),
    });
    this.quizFacade.getGenerationConfig().pipe(take(1)).subscribe({
      next: ({ provider, model }) => {
        this.generationFournisseur = provider;
        this.generationModele = model;
        this.changeDetector.markForCheck();
      },
    });
    this.chargerQuiz();
  }

  cours: Course[] = [];
  quizs: Quiz[] = [];
  quizSelectionne: Quiz | null = null;
  quizADupliquer: Quiz | null = null;
  quizADepublier: Quiz | null = null;
  quizPublieConfirmation: { titre: string; coursTitre: string | null } | null = null;
  coursCibleDuplicationId = '';
  duplicationEnCours = false;
  editeurOuvert = false;
  quizIdEnCours: string | null = null;
  actionQuizEnCours: string | null = null;
  chargementQuiz = true;
  erreur = '';
  erreurBareme = '';
  erreurChargement = '';
  message = '';
  sauvegardeEnCours = false;
  ongletEditeur: 'questions' | 'parametres' = 'questions';
  quizCreationModuleId: string | null = null;
  creationQuizCoursOuverte = false;
  editionTitreQuizOuverte = false;
  questionBanqueSelectionnees = new Map<string, AssessmentQuestionDraft>();
  questionsHorsBanqueSelectionnees: AssessmentQuestionDraft[] = [];
  private creationQuizDemandee = false;
  private retourSelectionApresCreation: RetourSelectionApresCreation | null = null;
  quizProgressionTerminee = false;
  readonly etapesProgressionQuiz = [
    'Créer des consignes',
    'Banque de questions',
    'Créer un QCM ',
    'Sélection des questions',
    'Planification',
  ];
  quizSettings: QuizEditorSettings = this.nouveauxParametresQuiz();
  questions: AssessmentQuestionDraft[] = [];
  processusOptions: ParametrageOption[] = [];
  recherche = '';
  filtreActif = 'Tous';
  modulesOuverts = new Set<string>();
  moduleGenerationId: string | null = null;
  moduleGenerationTitle = '';
  generationPourBanqueCours = false;
  generationNombreQuestions = 5;
  generationDifficulte: QuizGenerationRequest['difficulte'] = 'INTERMEDIAIRE';
  generationTypesQuestion: AssessmentQuestionType[] = ['SINGLE_CHOICE', 'TRUE_FALSE'];
  generationEnCours = false;
  generationFournisseur = 'Groq';
  generationModele = 'openai/gpt-oss-120b';
  generationErreur = '';
  readonly typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'VISUAL_IDENTIFICATION', label: 'Identification visuelle' },
    { value: 'FORM', label: 'Formulaire' },
    { value: 'TRUE_FALSE', label: 'Vrai ou faux' },
    { value: 'FILL_IN_THE_BLANK', label: 'Texte à trous' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'LONG_TEXT', label: 'Réponse longue' },
  ];
  readonly typesQuestionIA: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'TRUE_FALSE', label: 'Vrai ou faux' },
    { value: 'FILL_IN_THE_BLANK', label: 'Texte à trous' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'LONG_TEXT', label: 'Réponse longue' },
  ];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['coursContextuelId'] || changes['modePage']) {
      this.quizProgressionTerminee = false;
    }
    if (changes['demarrerCreationQuizInitiale']?.currentValue) {
      this.creationQuizDemandee = true;
    }
    this.ouvrirCreationQuizDemandee();
  }

  get filtres(): string[] {
    return ['Tous', 'Cours', 'Autres', ...this.processusOptions.map((option) => option.label)];
  }

  get editionBanqueQuestions(): boolean {
    return this.modePage === 'banque' && !!this.coursContextuelId;
  }

  get etapeProgressionQuiz(): number {
    if (this.quizCreationModuleId || this.creationQuizCoursOuverte) return 4;
    if (this.editeurOuvert && this.editionBanqueQuestions) return 2;
    if (this.editeurOuvert) return 3;
    if (this.quizProgressionTerminee) return 5;
    if (this.modePage === 'quiz') return 3;
    return 2;
  }

  get nombreQuestionsFiltres(): number {
    const quizs = this.coursContextuelId
      ? this.modePage === 'quiz'
        ? this.quizsDuCours()
        : this.banqueQuestionsParModule
          ? this.quizs.filter(
              (quiz) =>
                this.idCoursQuiz(quiz) === this.coursContextuelId &&
                this.idModuleQuiz(quiz) !== null,
            )
          : this.quizsBanqueDuCours()
      : this.quizsFiltres;
    return quizs.reduce((total, quiz) => total + quiz.questions.length, 0);
  }

  libelleBoutonCreationQuestions(module: CourseModule | null = null): string {
    const nombreQuestions = module
      ? this.nombreQuestionsDuModule(module.id)
      : this.nombreQuestionsFiltres;
    return nombreQuestions > 0 ? 'Ajouter des questions' : 'Créer des questions';
  }

  chargerQuiz(): void {
    this.chargementQuiz = true;
    this.erreurChargement = '';
    this.quizFacade.getQuizzes().subscribe({
      next: (quizs) => {
        this.quizs = quizs;
        this.supprimerBrouillonsVides(quizs);
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreurChargement =
          error.error?.detail ?? 'Impossible de charger les QCM enregistrés.';
        this.chargementQuiz = false;
        this.changeDetector.markForCheck();
      },
      complete: () => {
        this.chargementQuiz = false;
        this.ouvrirCreationQuizDemandee();
        this.changeDetector.markForCheck();
      },
    });
  }

  private supprimerBrouillonsVides(quizs: Quiz[]): void {
    const brouillonsVides = quizs.filter(
      (quiz) =>
        quiz.statut === 'BROUILLON' &&
        quiz.questions.length === 0 &&
        (!this.coursContextuelId || this.idCoursQuiz(quiz) === this.coursContextuelId),
    );
    if (!brouillonsVides.length) return;

    this.erreur = '';
    let supprimés = 0;
    const erreurs: string[] = [];
    from(brouillonsVides)
      .pipe(
        concatMap((quiz) =>
          this.quizFacade.delete(quiz.id).pipe(
            timeout({ first: 30_000 }),
            take(1),
            tap(() => {
              this.quizs = this.quizs.filter((item) => item.id !== quiz.id);
              supprimés += 1;
            }),
            catchError((error) => {
              erreurs.push(
                error.error?.detail ??
                  `Impossible de supprimer le brouillon vide « ${quiz.titre} ».`,
              );
              return EMPTY;
            }),
          ),
        ),
        finalize(() => {
          if (supprimés > 0) {
            this.message = `${supprimés} brouillon(s) vide(s) supprimé(s).`;
            this.quizsModifies.emit();
          }
          if (erreurs.length) this.erreur = erreurs.join(' ');
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe();
  }

  private nouveauxParametresQuiz(): QuizEditorSettings {
    return {
      title: '',
      description: '',
      courseId: '',
      moduleId: '',
      language: 'fr',
      difficulty: 'INTERMEDIAIRE',
      durationMinutes: null,
      attemptsAllowed: 1,
      passingScore: 10,
      passingGrade: 50,
      gradingMethod: 'HIGHEST',
      scoreMode: 'RANDOM',
      maxScore: 20,
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
      shuffleQuestions: false,
      shuffleAnswers: true,
      oneQuestionPerPage: false,
      showFeedback: true,
      availableFrom: '',
      availableUntil: '',
    };
  }

  private ouvrirCreationQuizDemandee(): void {
    if (!this.creationQuizDemandee || this.chargementQuiz) return;
    if (this.modePage === 'quiz') {
      if (!this.questionsDisponiblesDuCours().length) {
        this.creationQuizDemandee = false;
        this.erreur = 'Aucune banque de questions n’est encore disponible pour ces consignes.';
        return;
      }
      this.creationQuizDemandee = false;
      this.ouvrirCreationQuizPourCours();
      return;
    }
    if (!this.banqueQuestionsParModule) {
      if (!this.questionsDisponiblesDuCours().length) {
        this.creationQuizDemandee = false;
        this.erreur = 'Aucune question n’est encore associée à ces consignes.';
        return;
      }
      this.creationQuizDemandee = false;
      this.ouvrirCreationQuizPourCours();
      return;
    }
    const module = this.coursModules.find((item) => this.nombreQuestionsDuModule(item.id) > 0);
    if (!module) {
      this.creationQuizDemandee = false;
      this.erreur = 'Aucune question n’est encore associée aux modules des consignes.';
      return;
    }
    this.creationQuizDemandee = false;
    this.ouvrirCreationQuizDepuisBanque(module.id);
  }

  nouveauQuiz(moduleId = ''): void {
    if (this.coursContextuelId && this.modePage === 'quiz') {
      this.ouvrirCreationQuizPourCours();
      return;
    }
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.quizProgressionTerminee = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.editeurOuvert = true;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.quizIdEnCours = null;
    const moduleIdBanque = this.banqueQuestionsParModule
      ? moduleId || this.coursModules[0]?.id || ''
      : '';
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...(this.coursContextuelId
        ? {
            title: moduleIdBanque
              ? `Banque · ${this.titreModule(moduleIdBanque)}`
              : this.banqueQuestionsParModule
                ? this.nomQuizDuCours
                : `Banque · ${this.coursContextuelTitre ?? 'Consignes'}`,
            description: this.titreIntroductionQuizInitial.trim(),
            courseId: this.coursContextuelId,
            moduleId: moduleIdBanque,
          }
        : {}),
    };
    this.questions = [];
    if (moduleIdBanque) {
      this.modulesOuverts.add(moduleIdBanque);
      this.ajouterQuestion();
      this.recalculerRepartitionAleatoire();
    }
  }

  demanderCreationQuiz(): void {
    this.demandeCreationQuizDepuisBanque.emit();
  }

  peutGererQuiz(quiz: Quiz): boolean {
    return ['BROUILLON', 'VALIDE_N1', 'PLANIFIE'].includes(quiz.statut);
  }

  private dateVersChampLocal(date: string | null | undefined): string {
    if (!date) return '';
    const parsed = new Date(date);
    if (!Number.isFinite(parsed.getTime())) return '';
    return this.versDateHeureLocale(parsed);
  }

  private dateVersIsoUtc(date: string): string {
    if (!date) return '';
    const parsed = new Date(date);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : date;
  }

  private versDateHeureLocale(date: Date): string {
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return localDate.toISOString().slice(0, 16);
  }

  selectionnerModeCreationQuestions(module: CourseModule | null, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const mode = select.value;
    select.value = '';
    this.erreur = '';

    if (mode === 'manuelle') {
      this.nouveauQuiz(module?.id ?? '');
      return;
    }
    if (mode !== 'ia') return;

    const moduleSource = module ?? this.coursModules[0];
    if (!moduleSource) {
      this.erreur = 'Aucun module disponible pour générer des questions avec l’IA.';
      return;
    }
    this.ouvrirGenerationIA(moduleSource, !this.banqueQuestionsParModule);
  }

  basculerModule(moduleId: string): void {
    if (this.modulesOuverts.has(moduleId)) {
      this.modulesOuverts.delete(moduleId);
    } else {
      this.modulesOuverts.add(moduleId);
    }
  }

  moduleEstOuvert(moduleId: string): boolean {
    return this.modulesOuverts.has(moduleId);
  }

  quizsDuModule(moduleId: string): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idModuleQuiz(quiz) === moduleId &&
        (!this.coursContextuelId || this.idCoursQuiz(quiz) === this.coursContextuelId),
    );
  }

  quizsDuCours(): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idCoursQuiz(quiz) === this.coursContextuelId &&
        this.idModuleQuiz(quiz) === null &&
        !this.estBanqueCours(quiz),
    );
  }

  libelleBoutonSelectionQuestions(): string {
    return this.quizsDuCours().length > 0 ? 'Créer un QCM' : 'Sélectionner des questions';
  }

  quizsBanqueDuCours(): Quiz[] {
    return this.quizs.filter(
      (quiz) =>
        this.idCoursQuiz(quiz) === this.coursContextuelId &&
        (this.idModuleQuiz(quiz) !== null || this.estBanqueCours(quiz)),
    );
  }

  private estBanqueCours(quiz: Quiz): boolean {
    return (
      quiz.settings?.questionBank === true ||
      (this.idModuleQuiz(quiz) === null &&
        (this.estNomQuizDuCours(quiz.titre) || quiz.titre.startsWith('Banque · ')))
    );
  }

  estBanqueDeQuestions(quiz: Quiz): boolean {
    return (
      quiz.settings?.questionBank === true ||
      quiz.titre.startsWith('Banque · ') ||
      this.estNomQuizDuCours(quiz.titre)
    );
  }

  private estNomQuizDuCours(titre: string): boolean {
    const nomCours = this.nomQuizDuCours.slice('qcm-'.length);
    return titre === `qcm-${nomCours}` || titre === `quiz-${nomCours}`;
  }

  private idCoursQuiz(quiz: Quiz): string | null {
    return quiz.cours_id || quiz.settings?.courseId || null;
  }

  private idModuleQuiz(quiz: Quiz): string | null {
    return quiz.module_id || quiz.settings?.moduleId || null;
  }

  nombreQuestionsDuModule(moduleId: string): number {
    return this.quizsDuModule(moduleId).reduce(
      (total, quiz) => total + quiz.questions.length,
      0,
    );
  }

  titreModule(moduleId: string): string {
    return this.coursModules.find((module) => module.id === moduleId)?.titre ?? 'Module';
  }

  questionsDisponiblesDuModule(moduleId: string): QuestionBanqueEntry[] {
    return this.quizsDuModule(moduleId).flatMap((quiz) => {
      const questions = this.quizFacade.toDraftQuestions(quiz, TYPES_QUESTION_SUPPORTES);
      return questions?.map((question) => ({
        key: `${quiz.id}:${question.id}`,
        question,
      })) ?? [];
    });
  }

  questionsDisponiblesDuCours(): QuestionBanqueEntry[] {
    if (!this.banqueQuestionsParModule) {
      return this.quizsBanqueDuCours().flatMap((quiz) => {
        const questions = this.quizFacade.toDraftQuestions(quiz, TYPES_QUESTION_SUPPORTES);
        return questions?.map((question) => ({
          key: `${quiz.id}:${question.id}`,
          question,
        })) ?? [];
      });
    }
    return this.coursModules.flatMap((module) =>
      this.questionsDisponiblesDuModule(module.id).map((entry) => ({
        ...entry,
        moduleTitle: module.titre,
      })),
    );
  }

  questionsDisponiblesPourQuiz(): QuestionBanqueEntry[] {
    if (this.creationQuizCoursOuverte) return this.questionsDisponiblesDuCours();
    return this.quizCreationModuleId
      ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
      : [];
  }

  libelleReponseBrouillon(question: AssessmentQuestionDraft): string {
    const reponses = question.options
      .filter((option) => question.correctOptionIds.includes(option.id))
      .map((option) => option.label)
      .filter(Boolean);
    if (reponses.length) return reponses.join(', ');
    return question.correctAnswer.trim() || 'Non renseignée';
  }

  ouvrirCreationQuizDepuisBanque(moduleId: string): void {
    if (!this.nombreQuestionsDuModule(moduleId)) return;
    this.quizProgressionTerminee = false;
    this.quizCreationModuleId = moduleId;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = null;
    this.editeurOuvert = false;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: `QCM · ${this.titreModule(moduleId)}`,
      courseId: this.coursContextuelId ?? '',
      moduleId,
    };
  }

  private retournerALaSelectionApresCreation(
    quizEnregistre: Quiz,
    retour: RetourSelectionApresCreation,
    questionNouvelle: AssessmentQuestionDraft | null,
  ): void {
    this.modePage = 'quiz';
    this.creationQuizCoursOuverte = retour.creationQuizCoursOuverte;
    this.quizCreationModuleId = retour.creationQuizCoursOuverte ? null : retour.quizCreationModuleId;
    this.quizSettings = {
      ...retour.settings,
      questionPoints: { ...retour.settings.questionPoints },
    };
    this.editionTitreQuizOuverte = retour.editionTitre;
    this.quizIdEnCours = retour.quizId;
    this.questionBanqueSelectionnees = new Map(
      [...retour.questionsSelectionnees].map(([key, question]) => [
        key,
        this.copierQuestionPourQuiz(question),
      ]),
    );
    this.questionsHorsBanqueSelectionnees = [];

    const questionsSauvegardees = this.quizFacade.toDraftQuestions(
      quizEnregistre,
      TYPES_QUESTION_SUPPORTES,
    );
    const questionsSauvegardeesDisponibles = questionsSauvegardees ?? [];
    let entryNouvelle: QuestionBanqueEntry | undefined;
    if (questionNouvelle) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.title.trim() === questionNouvelle.title.trim(),
      );
    }
    if (!entryNouvelle && questionsSauvegardeesDisponibles.length) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.id ===
        questionsSauvegardeesDisponibles[questionsSauvegardeesDisponibles.length - 1].id,
      );
    }
    if (!entryNouvelle) {
      entryNouvelle = this.questionsDisponiblesPourQuiz().find((entry) =>
        entry.question.title.trim() === questionNouvelle?.title.trim(),
      );
    }
    if (entryNouvelle) {
      this.questionBanqueSelectionnees.set(
        entryNouvelle.key,
        this.copierQuestionPourQuiz(entryNouvelle.question),
      );
      this.quizSettings.scoreMode = 'RANDOM';
    }

    const availableEntries = this.creationQuizCoursOuverte
      ? this.questionsDisponiblesDuCours()
      : this.quizCreationModuleId
        ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
        : [];
    const selectedEntries = availableEntries.filter((entry) =>
      this.questionBanqueSelectionnees.has(entry.key),
    );
    const newIdsByOriginalId = new Map<string, string>();
    for (const entry of selectedEntries) {
      if (!newIdsByOriginalId.has(entry.question.id)) {
        newIdsByOriginalId.set(
          entry.question.id,
          this.questionBanqueSelectionnees.get(entry.key)!.id,
        );
      }
    }
    this.questions = selectedEntries.map((entry) => {
      const question = this.questionBanqueSelectionnees.get(entry.key)!;
      return {
        ...question,
        showIfQuestionId: question.showIfQuestionId
          ? newIdsByOriginalId.get(entry.question.showIfQuestionId) ?? ''
          : '',
      };
    });
    this.recalculerRepartitionAleatoire();
    this.message = 'Nouvelle question enregistrée et automatiquement sélectionnée.';
  }

  private ouvrirCreationQuizPourCours(): void {
    if (!this.coursContextuelId || !this.questionsDisponiblesDuCours().length) return;
    this.quizProgressionTerminee = false;
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = true;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = null;
    this.quizSelectionne = null;
    this.editeurOuvert = false;
    this.editionTitreQuizOuverte = false;
    this.erreur = '';
    this.erreurBareme = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: this.titreQuizInitial.trim() || this.titreQuizParDefautDuCours(),
      description: this.titreIntroductionQuizInitial.trim(),
      courseId: this.coursContextuelId,
      moduleId: '',
    };
  }

  fermerCreationQuizDepuisBanque(): void {
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.editionTitreQuizOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.questions = [];
    this.erreur = '';
    this.erreurBareme = '';
  }

  allerALaBanqueQuestions(): void {
    this.retourSelectionApresCreation = {
      quizId: this.quizIdEnCours,
      settings: {
        ...this.quizSettings,
        questionPoints: { ...this.quizSettings.questionPoints },
      },
      editionTitre: this.editionTitreQuizOuverte,
      creationQuizCoursOuverte: this.creationQuizCoursOuverte,
      quizCreationModuleId: this.quizCreationModuleId,
      questionsSelectionnees: new Map(
        [...this.questionBanqueSelectionnees].map(([key, question]) => [
          key,
          this.copierQuestionPourQuiz(question),
        ]),
      ),
      questionNouvelle: null,
    };
    if (this.questions.length) {
      this.preparerBrouillon(() => this.ouvrirFormulaireNouvelleQuestionBanque());
      return;
    }
    this.ouvrirFormulaireNouvelleQuestionBanque();
  }

  selectionnerQuestionsDuQcm(): void {
    if (!this.coursContextuelId || !this.quizIdEnCours || !this.questions.length) return;

    this.preparerBrouillon(() => {
      const entreesDisponibles = this.questionsDisponiblesDuCours();
      const entreesSelectionnees = new Map<string, AssessmentQuestionDraft>();
      const questionsHorsBanque: AssessmentQuestionDraft[] = [];
      const clesUtilisees = new Set<string>();

      for (const question of this.questions) {
        const titre = question.title.trim().toLocaleLowerCase('fr');
        const entree =
          entreesDisponibles.find(
            (item) => !clesUtilisees.has(item.key) && item.question.id === question.id,
          ) ??
          entreesDisponibles.find(
            (item) =>
              !clesUtilisees.has(item.key) &&
              item.question.title.trim().toLocaleLowerCase('fr') === titre,
          );
        if (entree) {
          clesUtilisees.add(entree.key);
          entreesSelectionnees.set(entree.key, this.copierQuestionPourQuiz(question));
        } else {
          questionsHorsBanque.push(question);
        }
      }

      this.modePage = 'quiz';
      this.creationQuizCoursOuverte = true;
      this.quizCreationModuleId = null;
      this.questionBanqueSelectionnees = entreesSelectionnees;
      this.questionsHorsBanqueSelectionnees = questionsHorsBanque;
      this.editeurOuvert = false;
      this.erreur = '';
      this.message = '';
      this.quizProgressionTerminee = false;
      this.actualiserQuestionsDepuisBanque(entreesDisponibles);
    });
  }

  private ouvrirFormulaireNouvelleQuestionBanque(): void {
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questionsHorsBanqueSelectionnees = [];
    this.quizSelectionne = null;
    this.erreur = '';
    this.erreurBareme = '';
    this.modePage = 'banque';
    this.banqueQuestionsDemandee.emit();
    const moduleId = this.banqueQuestionsParModule ? this.coursModules[0]?.id ?? '' : '';
    this.nouveauQuiz(moduleId);
    if (!this.questions.length) {
      this.ajouterQuestion();
      this.recalculerRepartitionAleatoire();
    }
    setTimeout(() => {
      if (this.editeurOuvert && this.modePage === 'banque') {
        this.quizEditor?.focusDernierEnonce();
      }
    });
  }

  basculerQuestionBanque(entry: QuestionBanqueEntry, checked: boolean): void {
    if (checked && !this.questionBanqueSelectionnees.has(entry.key)) {
      this.questionBanqueSelectionnees.set(entry.key, this.copierQuestionPourQuiz(entry.question));
    } else if (!checked) {
      this.questionBanqueSelectionnees.delete(entry.key);
    }

    const availableEntries = this.creationQuizCoursOuverte
      ? this.questionsDisponiblesDuCours()
      : this.quizCreationModuleId
        ? this.questionsDisponiblesDuModule(this.quizCreationModuleId)
        : [];
    this.actualiserQuestionsDepuisBanque(availableEntries);
  }

  toutesQuestionsBanqueSelectionnees(): boolean {
    const entries = this.questionsDisponiblesPourQuiz();
    return entries.length > 0 && entries.every((entry) => this.questionBanqueSelectionnees.has(entry.key));
  }

  selectionPartielleQuestionsBanque(): boolean {
    const entries = this.questionsDisponiblesPourQuiz();
    const nombreSelectionne = entries.filter((entry) =>
      this.questionBanqueSelectionnees.has(entry.key),
    ).length;
    return nombreSelectionne > 0 && nombreSelectionne < entries.length;
  }

  basculerToutesQuestionsBanque(checked: boolean): void {
    const entries = this.questionsDisponiblesPourQuiz();
    for (const entry of entries) {
      if (checked) {
        if (!this.questionBanqueSelectionnees.has(entry.key)) {
          this.questionBanqueSelectionnees.set(
            entry.key,
            this.copierQuestionPourQuiz(entry.question),
          );
        }
      } else {
        this.questionBanqueSelectionnees.delete(entry.key);
      }
    }
    this.actualiserQuestionsDepuisBanque(entries);
  }

  private actualiserQuestionsDepuisBanque(availableEntries: QuestionBanqueEntry[]): void {
    const selectedEntries = availableEntries.filter((item) =>
      this.questionBanqueSelectionnees.has(item.key),
    );
    const newIdsByOriginalId = new Map<string, string>();
    for (const item of selectedEntries) {
      if (!newIdsByOriginalId.has(item.question.id)) {
        newIdsByOriginalId.set(
          item.question.id,
          this.questionBanqueSelectionnees.get(item.key)!.id,
        );
      }
    }
    this.questions = selectedEntries.map((item) => {
      const question = this.questionBanqueSelectionnees.get(item.key)!;
      return {
        ...question,
        showIfQuestionId: question.showIfQuestionId
          ? newIdsByOriginalId.get(item.question.showIfQuestionId) ?? ''
          : '',
      };
    });
    this.questions = [...this.questions, ...this.questionsHorsBanqueSelectionnees];
    this.recalculerRepartitionAleatoire();
  }

  recalculerRepartitionAleatoire(): void {
    if (this.quizSettings.scoreMode !== 'RANDOM') return;
    if (!this.questions.length) {
      this.quizSettings.questionPoints = {};
      this.verifierTotalBareme();
      return;
    }
    const total = Math.round(Number(this.quizSettings.maxScore ?? 20) * 100);
    if (!Number.isSafeInteger(total) || total < 1) return;
    const base = Math.floor(total / this.questions.length);
    const pointsRestants = total % this.questions.length;
    const indices = this.questions.map((_, index) => index);
    for (let index = indices.length - 1; index > 0; index--) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [indices[index], indices[randomIndex]] = [indices[randomIndex], indices[index]];
    }
    const indicesSupplementaires = new Set(indices.slice(0, pointsRestants));
    this.quizSettings.questionPoints = Object.fromEntries(
      this.questions.map((question, index) => [
        question.id,
        (base + (indicesSupplementaires.has(index) ? 1 : 0)) / 100,
      ]),
    );
    this.verifierTotalBareme();
  }

  pointsAttribuesQuestion(question: AssessmentQuestionDraft): number {
    return this.quizSettings.scoreMode === 'RANDOM'
      ? (this.quizSettings.questionPoints?.[question.id] ?? question.points)
      : question.points;
  }

  totalPointsAttribues(): number {
    return this.questions.reduce(
      (total, question) => total + this.pointsAttribuesQuestion(question),
      0,
    );
  }

  get baremeValide(): boolean {
    if (this.editionBanqueQuestions && !this.quizCreationModuleId && !this.creationQuizCoursOuverte) {
      return true;
    }
    if (this.erreurBareme) return false;
    if (!this.questions.length) return false;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    if (!Number.isFinite(maxScore) || maxScore <= 0) return false;
    if (!this.noteSeuilAccepteValide) return false;
    if (Math.abs(this.totalPointsAttribues() - maxScore) > 0.001) return false;
    return this.quizSettings.scoreMode !== 'RANDOM' || this.repartitionAleatoireValide();
  }

  private get noteSeuilAccepteValide(): boolean {
    const passingScore = this.quizSettings.passingScore;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    return (
      typeof passingScore === 'number' &&
      Number.isFinite(passingScore) &&
      passingScore >= 0 &&
      passingScore <= maxScore &&
      Math.abs(passingScore * 100 - Math.round(passingScore * 100)) <= 0.000001
    );
  }

  mettreAJourNoteMaximale(): void {
    this.erreurBareme = '';
    this.recalculerRepartitionAleatoire();
    this.verifierTotalBareme();
  }

  mettreAJourNoteSeuilAccepte(): void {
    this.erreur = '';
    this.verifierTotalBareme();
  }

  mettreAJourPointsQuestion(question: AssessmentQuestionDraft, points: number): void {
    if (!Number.isFinite(points)) return;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalPropose = this.totalPointsAttribues() - this.pointsAttribuesQuestion(question) + points;
    if (points > maxScore || totalPropose > maxScore + 0.000001) {
      this.erreurBareme = `Le total des points (${totalPropose.toLocaleString('fr-FR')}) dépasserait la note maximale configurée (${maxScore.toLocaleString('fr-FR')}). Réduisez les points d’une question ou augmentez la note maximale.`;
      return;
    }
    if (this.quizSettings.scoreMode === 'RANDOM') {
      this.questions = this.questions.map((current) => ({
        ...current,
        points: this.pointsAttribuesQuestion(current),
      }));
      this.quizSettings.scoreMode = 'CUSTOM';
      delete this.quizSettings.questionPoints;
    }
    const questionMiseAJour = this.questions.find((current) => current.id === question.id);
    if (questionMiseAJour) questionMiseAJour.points = points;
    this.verifierTotalBareme();
  }

  maxPointsQuestion(question: AssessmentQuestionDraft): number {
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalAutresQuestions = this.totalPointsAttribues() - this.pointsAttribuesQuestion(question);
    return Math.max(0.01, maxScore - totalAutresQuestions);
  }

  private verifierTotalBareme(): void {
    if (!this.noteSeuilAccepteValide) {
      this.erreurBareme =
        'La note seuil accepté doit être comprise entre 0 et la note maximale, avec au plus deux décimales.';
      return;
    }
    if (!this.questions.length) {
      this.erreurBareme = '';
      return;
    }
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalPoints = this.totalPointsAttribues();
    this.erreurBareme =
      Number.isFinite(maxScore) && Math.abs(totalPoints - maxScore) > 0.001
        ? `Le total attribué aux questions (${totalPoints.toLocaleString('fr-FR')}) doit être égal à la note maximale configurée (${maxScore.toLocaleString('fr-FR')}). Ajustez les points des questions.`
        : '';
  }

  private repartitionAleatoireValide(): boolean {
    const points = this.quizSettings.questionPoints;
    if (!points || Object.keys(points).length !== this.questions.length) return false;
    const values = this.questions.map((question) => points[question.id]);
    if (!values.length) return false;
    if (values.some((value) => !Number.isFinite(value) || value < 0)) return false;
    const total = Number(this.quizSettings.maxScore ?? 20);
    return (
      Math.abs(values.reduce((sum, value) => sum + value, 0) - total) <= 0.001 &&
      Math.max(...values) - Math.min(...values) <= 0.010001
    );
  }

  private copierQuestionPourQuiz(question: AssessmentQuestionDraft): AssessmentQuestionDraft {
    const id = this.nouvelIdentifiant('question');
    const sourceOptions = question.options ?? [];
    const sourceMatrixRows = question.matrixRows ?? [];
    const sourceMatrixColumns = question.matrixColumns ?? [];
    const sourceCorrectOptionIds = question.correctOptionIds ?? [];
    const options = sourceOptions.map((option, index) => ({
      ...option,
      id: `${id}-option-${index + 1}`,
    }));
    const optionIds = new Map(sourceOptions.map((option, index) => [option.id, options[index].id]));
    const matrixRows = sourceMatrixRows.map((row, index) => ({
      ...row,
      id: `${id}-row-${index + 1}`,
    }));
    const matrixColumns = sourceMatrixColumns.map((column, index) => ({
      ...column,
      id: `${id}-column-${index + 1}`,
    }));
    const rowIds = new Map(sourceMatrixRows.map((row, index) => [row.id, matrixRows[index].id]));
    const columnIds = new Map(
      sourceMatrixColumns.map((column, index) => [column.id, matrixColumns[index].id]),
    );
    const correctMatrix: Record<string, string> = {};
    for (const [rowId, columnId] of Object.entries(question.correctMatrix ?? {})) {
      const newRowId = rowIds.get(rowId);
      const newColumnId = columnIds.get(columnId);
      if (newRowId && newColumnId) correctMatrix[newRowId] = newColumnId;
    }
    return {
      ...question,
      id,
      options,
      matrixRows,
      matrixColumns,
      correctMatrix,
      correctOptionIds: sourceCorrectOptionIds
        .map((optionId) => optionIds.get(optionId))
        .filter((optionId): optionId is string => !!optionId),
      source: question.source ? { ...question.source } : null,
    };
  }

  private nouvelIdentifiant(prefix: string): string {
    return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
  }

  ouvrirGenerationIA(module: CourseModule, pourBanqueCours = false): void {
    this.moduleGenerationId = module.id;
    this.moduleGenerationTitle = module.titre;
    this.generationPourBanqueCours = pourBanqueCours;
    this.generationNombreQuestions = 5;
    this.generationDifficulte = 'INTERMEDIAIRE';
    this.generationTypesQuestion = ['SINGLE_CHOICE', 'TRUE_FALSE'];
    this.generationErreur = '';
  }

  actualiserModuleGeneration(moduleId: string): void {
    const module = this.coursModules.find((item) => item.id === moduleId);
    if (!module) return;
    this.moduleGenerationId = module.id;
    this.moduleGenerationTitle = module.titre;
  }

  fermerGenerationIA(): void {
    if (this.generationEnCours) return;
    this.moduleGenerationId = null;
    this.generationPourBanqueCours = false;
    this.generationErreur = '';
  }

  basculerTypeGeneration(type: AssessmentQuestionType, checked: boolean): void {
    this.generationTypesQuestion = checked
      ? [...new Set([...this.generationTypesQuestion, type])]
      : this.generationTypesQuestion.filter((item) => item !== type);
  }

  genererQuizAvecIA(): void {
    if (!this.coursContextuelId || !this.moduleGenerationId || this.generationEnCours) return;
    if (
      !Number.isInteger(this.generationNombreQuestions) ||
      this.generationNombreQuestions < 1 ||
      this.generationNombreQuestions > 10
    ) {
      this.generationErreur = 'Le nombre de questions doit être compris entre 1 et 10.';
      return;
    }
    if (!this.generationTypesQuestion.length) {
      this.generationErreur = 'Sélectionnez au moins un type de question.';
      return;
    }

    const moduleId = this.moduleGenerationId;
    const generationPourBanqueCours = this.generationPourBanqueCours;
    this.generationEnCours = true;
    this.generationErreur = '';
    this.quizFacade
      .generate({
        cours_id: this.coursContextuelId,
        module_id: moduleId,
        titre: `Banque · ${this.moduleGenerationTitle}`,
        nombre_questions: this.generationNombreQuestions,
        difficulte: this.generationDifficulte,
        types_question: [...this.generationTypesQuestion],
        langue: 'fr',
      })
      .pipe(
        timeout({ first: 240_000 }),
        take(1),
        finalize(() => {
          this.generationEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (draft) => {
          this.quizIdEnCours = null;
          this.quizSettings = {
            ...this.nouveauxParametresQuiz(),
            ...draft.settings,
            courseId: this.coursContextuelId ?? '',
            ...(generationPourBanqueCours
              ? {
                  title: `Banque · ${this.coursContextuelTitre ?? 'Consignes'}`,
                  moduleId: '',
                }
              : { moduleId }),
          };
          this.questions = draft.questions.map((question) => ({
            ...question,
            options: question.options.map((option) => ({ ...option })),
            formFields: question.formFields?.map((field) => ({ ...field })) ?? [],
            matrixRows: question.matrixRows.map((row) => ({ ...row })),
            matrixColumns: question.matrixColumns.map((column) => ({ ...column })),
            correctMatrix: { ...question.correctMatrix },
            correctOptionIds: [...question.correctOptionIds],
            source: question.source ? { ...question.source } : null,
          }));
          this.moduleGenerationId = null;
          this.generationPourBanqueCours = false;
          this.editeurOuvert = true;
          this.quizSelectionne = null;
          this.ongletEditeur = 'questions';
          this.message = 'Brouillon généré. Relisez et modifiez les questions avant de les enregistrer.';
          this.changeDetector.markForCheck();
        },
        error: (error) => {
          this.generationErreur =
            (error.name === 'TimeoutError' && 'La génération prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de générer un QCM pour ce module.';
          this.changeDetector.markForCheck();
        },
      });
  }

  get nomQuizDuCours(): string {
    const nomCours = (this.coursContextuelTitre ?? 'cours')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return `qcm-${nomCours || 'cours'}`;
  }

  titreQuizParDefautDuCours(): string {
    const nomCours = (this.coursContextuelTitre ?? 'cours')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cours';
    const prefixes = [`qcm-${nomCours}-`, `quiz-${nomCours}-`];
    const quizs = this.quizsDuCours();
    const numerosExistants = quizs.map((quiz) => {
      const titre = quiz.titre.toLocaleLowerCase('fr');
      const prefixe = prefixes.find((candidate) => titre.startsWith(candidate));
      const numero = prefixe ? titre.slice(prefixe.length) : '';
      return /^\d+$/.test(numero) ? Number(numero) : 0;
    });
    const prochainNumero = Math.max(quizs.length, ...numerosExistants) + 1;
    return `${prefixes[0]}${prochainNumero}`;
  }

  modifierQuiz(quiz: Quiz): void {
    if (!this.peutGererQuiz(quiz)) return;
    const questions = this.quizFacade.toDraftQuestions(
      quiz,
      TYPES_QUESTION_SUPPORTES,
    );
    if (!questions) {
      this.erreur = 'Ce QCM contient un ancien type de question qui ne peut pas être modifié ici.';
      return;
    }
    questions.forEach((question) => this.questionEditor.applyDefaultFeedback(question, 'QUIZ'));

    const settings = quiz.settings ?? {};
    const maxScore = Number(settings.maxScore ?? 20);
    this.questionsHorsBanqueSelectionnees = [];
    this.quizIdEnCours = quiz.id;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...settings,
      maxScore: settings.maxScore ?? 20,
      passingScore:
        settings.passingScore ??
        (maxScore * Number(settings.passingGrade ?? 50)) / 100,
      title: settings.title ?? quiz.titre,
      description: settings.description ?? quiz.description ?? '',
      courseId: this.coursContextuelId ?? settings.courseId ?? quiz.cours_id ?? '',
      moduleId: settings.moduleId ?? quiz.module_id ?? '',
      language: settings.language ?? quiz.langue,
      difficulty: settings.difficulty ?? quiz.niveau,
      durationMinutes: settings.durationMinutes ?? quiz.duree_minutes ?? null,
    };
    this.questions = questions;
    this.recalculerRepartitionAleatoire();
    this.quizSelectionne = null;
    this.editeurOuvert = true;
    this.erreur = '';
    this.message = '';
    this.ongletEditeur = 'questions';
  }

  traiterActionEditeur(action: QuizEditorAction): void {
    switch (action.type) {
      case 'close':
        this.editeurOuvert = false;
        this.retourSelectionApresCreation = null;
        if (this.quizCreationModuleId || this.creationQuizCoursOuverte) {
          this.fermerCreationQuizDepuisBanque();
        }
        break;
      case 'example':
        this.chargerExempleQuiz();
        break;
      case 'save':
        this.preparerBrouillon();
        break;
      case 'select-questions':
        this.selectionnerQuestionsDuQcm();
        break;
      case 'add-question':
        this.ajouterQuestion(action.questionType);
        this.recalculerRepartitionAleatoire();
        break;
      case 'delete-question':
        this.supprimerQuestion(action.index);
        this.recalculerRepartitionAleatoire();
        break;
      case 'move-question':
        this.deplacerQuestion(action.index, action.direction);
        break;
      case 'change-question-type':
        this.changerTypeQuestion(action.question);
        break;
      case 'add-option':
        this.ajouterOption(action.question);
        break;
      case 'delete-option':
        this.supprimerOption(action.question, action.index);
        break;
      case 'move-option':
        this.deplacerOption(action.question, action.index, action.direction);
        break;
      case 'add-matrix-element':
        this.ajouterElementMatrice(action.question, action.axis);
        break;
      case 'delete-matrix-element':
        this.supprimerElementMatrice(action.question, action.axis, action.index);
        break;
      case 'toggle-correct-answer':
        this.basculerBonneReponse(action.question, action.optionId);
        break;
    }
  }

  ajouterQuestion(type: AssessmentQuestionType = 'SINGLE_CHOICE'): void {
    this.questionEditor.addQuestion(this.questions, type, 'QUIZ');
  }

  chargerExempleQuiz(): void {
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: this.coursContextuelId ? this.nomQuizDuCours : 'Évaluation sécurité — premiers gestes',
      description:
        'QCM de validation sur les règles élémentaires de sécurité. Répondez à chaque question sans rédaction libre.',
      courseId: this.coursContextuelId ?? this.cours[0]?.id ?? '',
      moduleId: this.quizSettings.moduleId || this.coursModules[0]?.id || '',
      durationMinutes: 8,
      attemptsAllowed: 2,
      passingScore: 14,
      passingGrade: 70,
      gradingMethod: 'HIGHEST',
      shuffleQuestions: false,
      shuffleAnswers: true,
    };

    const first = this.questionEditor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    first.title = 'Avant toute intervention, quelle action doit être réalisée ?';
    first.points = 2;
    first.options = [
      { id: `${first.id}-a`, label: 'Identifier les risques et isoler la machine', score: 1 },
      { id: `${first.id}-b`, label: 'Démarrer immédiatement l’outil', score: 0 },
      { id: `${first.id}-c`, label: 'Retirer la protection sans vérifier', score: 0 },
    ];
    first.correctOptionIds = [`${first.id}-a`];
    first.feedbackCorrect = 'Bonne réponse. Il faut toujours identifier les risques et isoler la machine.';
    first.feedbackIncorrect = 'La machine doit être isolée et les risques identifiés avant toute intervention.';

    const second = this.questionEditor.createQuestion('TRUE_FALSE', 'QUIZ');
    second.title = 'Une consigne de sécurité peut être levée seulement par la personne qui l’a déposée.';
    second.points = 2;
    second.correctOptionIds = [`${second.id}-true`];
    second.feedbackCorrect = 'Correct. La consignation ne doit être levée que par la personne responsable.';

    const third = this.questionEditor.createQuestion('MULTIPLE_CHOICE', 'QUIZ');
    third.title = 'Quels équipements permettent de se protéger contre les risques électriques ?';
    third.points = 3;
    third.options = [
      { id: `${third.id}-a`, label: 'Gants isolants', score: 1 },
      { id: `${third.id}-b`, label: 'Lunettes de protection', score: 1 },
      { id: `${third.id}-c`, label: 'Clé de désarmement électrique', score: 1 },
      { id: `${third.id}-d`, label: 'Chaussures ouvertes', score: 0 },
    ];
    third.correctOptionIds = [`${third.id}-a`, `${third.id}-b`, `${third.id}-c`];
    third.feedbackCorrect = 'Correct. Ces équipements contribuent à une protection adaptée.';
    third.feedbackIncorrect = 'Les équipements adaptés sont les gants isolants, les lunettes et la clé de désarmement.';

    const fourth = this.questionEditor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    fourth.title = 'Quel signal indique une situation d’urgence ?';
    fourth.points = 2;
    fourth.options = [
      { id: `${fourth.id}-a`, label: 'Signal sonore d’alarme', score: 1 },
      { id: `${fourth.id}-b`, label: 'Un simple message verbal', score: 0 },
      { id: `${fourth.id}-c`, label: 'Une pause de quelques secondes', score: 0 },
    ];
    fourth.correctOptionIds = [`${fourth.id}-a`];

    const fifth = this.questionEditor.createQuestion('TRUE_FALSE', 'QUIZ');
    fifth.title = 'Le port d’une écharpe de sécurité est obligatoire lors d’un déplacement en zone de circulation.';
    fifth.points = 1;
    fifth.correctOptionIds = [`${fifth.id}-true`];

    this.questions = [first, second, third, fourth, fifth];
    this.erreur = '';
  }

  supprimerQuestion(index: number): void {
    this.questionEditor.removeQuestion(this.questions, index);
  }

  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    this.questionEditor.changeQuestionType(question, 'QUIZ');
  }

  ajouterElementMatrice(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    this.questionEditor.addMatrixElement(question, axis);
  }

  supprimerElementMatrice(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    this.questionEditor.removeMatrixElement(question, axis, index);
  }

  deplacerOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    this.questionEditor.moveOption(question, index, direction);
  }

  ajouterOption(question: AssessmentQuestionDraft): void {
    this.questionEditor.addOption(question, 'QUIZ');
  }

  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    this.questionEditor.removeOption(question, index);
  }

  basculerBonneReponse(question: AssessmentQuestionDraft, optionId: string): void {
    this.questionEditor.toggleCorrectAnswer(question, optionId);
  }

  deplacerQuestion(index: number, direction: -1 | 1): void {
    this.questionEditor.moveQuestion(this.questions, index, direction);
  }

  get payloadQuiz(): AssessmentDraftPayload<QuizEditorSettings> {
    return {
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'QUIZ',
      settings: {
        ...this.quizSettings,
        availableFrom: this.dateVersIsoUtc(this.quizSettings.availableFrom),
        availableUntil: this.dateVersIsoUtc(this.quizSettings.availableUntil),
        questionBank:
          this.editionBanqueQuestions && !this.quizCreationModuleId && !this.creationQuizCoursOuverte,
      },
      questions: this.questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({ ...option })),
        matrixRows: question.matrixRows.map((option) => ({ ...option })),
        matrixColumns: question.matrixColumns.map((option) => ({ ...option })),
        correctMatrix: { ...question.correctMatrix },
        correctOptionIds: [...question.correctOptionIds],
      })),
    };
  }

  preparerBrouillon(apresSauvegarde?: () => void): void {
    this.message = '';
    if (this.retourSelectionApresCreation) {
      this.retourSelectionApresCreation.questionNouvelle =
        this.questions[this.questions.length - 1]
          ? this.copierQuestionPourQuiz(this.questions[this.questions.length - 1])
          : null;
    }
    if (this.quizIdEnCours && this.questions.length === 0) {
      const quiz =
        this.quizs.find((item) => item.id === this.quizIdEnCours) ??
        (this.quizSelectionne?.id === this.quizIdEnCours ? this.quizSelectionne : null);
      if (!quiz) {
        this.erreur = 'Impossible de retrouver le brouillon vide à supprimer.';
        return;
      }
      this.supprimerQuiz(quiz);
      return;
    }
    if (this.coursContextuelId) {
      this.quizSettings.courseId = this.coursContextuelId;
    }
    if (
      this.coursContextuelId &&
      this.modePage === 'banque' &&
      this.banqueQuestionsParModule &&
      !this.quizSettings.moduleId
    ) {
      this.erreur = 'Sélectionnez un module pour ce QCM.';
      return;
    }
    if (
      !this.quizSettings.title.trim() ||
      (this.questions.length === 0 && !this.quizIdEnCours) ||
      this.questions.some((question) => !question.title.trim())
    ) {
      this.erreur =
        this.quizIdEnCours
          ? 'Renseignez un titre et chaque énoncé.'
          : 'Renseignez un titre, au moins une question et chaque énoncé.';
      return;
    }
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    if (
      !Number.isFinite(maxScore) ||
      maxScore <= 0 ||
      maxScore > 999.99 ||
      Math.abs(maxScore * 100 - Math.round(maxScore * 100)) > 0.000001
    ) {
      this.erreur = 'La note maximale doit être comprise entre 0,01 et 999,99, avec au plus deux décimales.';
      this.ongletEditeur = 'parametres';
      return;
    }
    const passingScore = this.quizSettings.passingScore;
    if (
      typeof passingScore !== 'number' ||
      !Number.isFinite(passingScore) ||
      passingScore < 0 ||
      passingScore > maxScore ||
      Math.abs(passingScore * 100 - Math.round(passingScore * 100)) > 0.000001
    ) {
      this.erreur =
        'La note seuil accepté doit être comprise entre 0 et la note maximale, avec au plus deux décimales.';
      this.erreurBareme = this.erreur;
      this.ongletEditeur = 'questions';
      return;
    }
    if (
      this.quizSettings.scoreMode === 'RANDOM' &&
      maxScore * 100 < this.questions.length
    ) {
      this.erreur = 'La note maximale doit permettre d’attribuer au moins 0,01 point à chaque question.';
      this.ongletEditeur = 'parametres';
      return;
    }
    this.quizSettings.maxScore = maxScore;
    this.quizSettings.passingScore = passingScore;
    if (
      this.quizSettings.scoreMode === 'CUSTOM' &&
      this.questions.some((question) => !Number.isFinite(question.points) || question.points < 0.01)
    ) {
      this.erreur = 'Attribuez au moins 0,01 point à chaque question.';
      this.ongletEditeur = 'questions';
      return;
    }
    if (this.quizSettings.scoreMode === 'RANDOM' && !this.repartitionAleatoireValide()) {
      this.recalculerRepartitionAleatoire();
    }
    if (!this.baremeValide) {
      this.verifierTotalBareme();
      this.erreur = this.erreurBareme;
      this.ongletEditeur = 'questions';
      return;
    }
    if (
      this.quizSettings.availableFrom &&
      this.quizSettings.availableUntil &&
      this.quizSettings.availableFrom > this.quizSettings.availableUntil
    ) {
      this.erreur = 'La date de fin doit être postérieure à la date de début.';
      this.ongletEditeur = 'parametres';
      return;
    }
    const questionAvecChoixIncomplets = this.questions.some((question) => {
      const choixObligatoires =
        question.type === 'SINGLE_CHOICE' ||
        question.type === 'MULTIPLE_CHOICE' ||
        question.type === 'VISUAL_IDENTIFICATION' ||
        question.type === 'TRUE_FALSE' ||
        question.type === 'DROPDOWN';
      const nombreBonnesReponsesMinimum = question.type === 'MULTIPLE_CHOICE' ? 2 : 1;
      const reponsesCorrectesDistinctes = new Set(question.correctOptionIds);
      if (
        (choixObligatoires &&
          (question.options.length < 2 ||
            question.options.some((option) =>
              question.type === 'VISUAL_IDENTIFICATION'
                ? !option.imageUrl?.trim()
                : !option.label.trim(),
            ) ||
            reponsesCorrectesDistinctes.size < nombreBonnesReponsesMinimum ||
            (question.type === 'VISUAL_IDENTIFICATION' && reponsesCorrectesDistinctes.size !== 1) ||
            question.correctOptionIds.some(
              (optionId) => !question.options.some((option) => option.id === optionId),
            ))) ||
        (question.type === 'FORM' &&
          (!question.imageUrl?.trim() ||
            question.formFields.length === 0 ||
            question.formFields.some(
              (field) => !field.label.trim() || !field.correctAnswer?.trim(),
            ) ||
            new Set(question.formFields.map((field) => field.id)).size !== question.formFields.length)) ||
        (question.type === 'RANKING' &&
          (question.options.length < 2 || question.options.some((option) => !option.label.trim()))) ||
        (question.type === 'MATRIX' &&
          (question.matrixRows.length < 2 ||
            question.matrixColumns.length < 2 ||
            [...question.matrixRows, ...question.matrixColumns].some((item) => !item.label.trim()) ||
            question.matrixRows.some((row) => {
              const columnId = question.correctMatrix?.[row.id];
              return !columnId || !question.matrixColumns.some((column) => column.id === columnId);
            }))) ||
        (['RATING', 'NPS', 'NUMERIC'].includes(question.type) &&
          (question.minimum === undefined ||
            question.maximum === undefined ||
            question.minimum >= question.maximum)) ||
        (['SHORT_TEXT', 'LONG_TEXT', 'NUMERIC', 'RATING', 'NPS', 'DATE', 'FILL_IN_THE_BLANK'].includes(question.type) &&
          !question.correctAnswer.trim()) ||
        (question.type === 'NPS' && (question.minimum !== 0 || question.maximum !== 10))
      ) {
        return true;
      }
      return false;
    });
    if (questionAvecChoixIncomplets) {
      this.erreur =
        'Vérifiez les questions : les choix doivent être complets, les formulaires doivent avoir une image et des champs avec réponses attendues, et les choix multiples au moins deux bonnes réponses.';
      this.ongletEditeur = 'questions';
      return;
    }
    if (
      this.questions.some(
        (question, index) =>
          question.showIfQuestionId &&
          (!this.questions.slice(0, index).some((previous) => previous.id === question.showIfQuestionId) ||
            !question.showIfValue.trim()),
      )
    ) {
      this.erreur = 'Chaque règle conditionnelle doit cibler une question précédente et une réponse.';
      this.ongletEditeur = 'questions';
      return;
    }
    this.sauvegardeEnCours = true;
    this.erreur = '';
    const save = this.quizFacade.save(this.quizIdEnCours, this.payloadQuiz);
    save
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.sauvegardeEnCours = false;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (quiz) => {
          const retourSelection = this.retourSelectionApresCreation;
          const questionNouvelle = retourSelection?.questionNouvelle ?? null;
          const retourVersSelection =
            !!retourSelection &&
            this.payloadQuiz.settings.questionBank === true;
          if (retourSelection && !retourVersSelection) {
            retourSelection.quizId = quiz.id;
          }
          this.quizProgressionTerminee = !this.payloadQuiz.settings.questionBank;
          this.quizs = [quiz, ...this.quizs.filter((item) => item.id !== quiz.id)];
          this.editeurOuvert = false;
          if (retourVersSelection) {
            this.retournerALaSelectionApresCreation(quiz, retourSelection, questionNouvelle);
            this.retourSelectionApresCreation = null;
            this.quizsModifies.emit();
            return;
          }
          if (this.quizCreationModuleId) {
            this.quizCreationModuleId = null;
            this.questionBanqueSelectionnees.clear();
          }
          if (this.creationQuizCoursOuverte) {
            this.creationQuizCoursOuverte = false;
            this.questionBanqueSelectionnees.clear();
            this.questionsHorsBanqueSelectionnees = [];
          }
          this.quizIdEnCours = quiz.id;
          this.message =
            quiz.statut === 'VALIDE_N1'
              ? 'Le QCM a été enregistré et validé automatiquement.'
              : 'La banque de questions a été enregistrée.';
          this.quizsModifies.emit();
          apresSauvegarde?.();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'L’enregistrement prend trop de temps.') ||
            error.error?.detail ||
            'Impossible d’enregistrer le brouillon du QCM.';
        },
      });
  }

  get quizsFiltres(): Quiz[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.quizs.filter((quiz) => {
      if (this.coursContextuelId && this.idCoursQuiz(quiz) !== this.coursContextuelId) return false;
      const branche = this.getCategorie(quiz);
      const matchFiltre = this.filtreActif === 'Tous' || branche === this.filtreActif;
      const matchRecherche =
        !terme ||
        `${quiz.titre} ${quiz.description ?? ''} ${branche} ${this.libelleNiveau(quiz.niveau)}`
          .toLowerCase()
          .includes(terme);
      return matchFiltre && matchRecherche;
    });
  }

  getCategorie(quiz: Quiz): string {
    return this.idCoursQuiz(quiz) || quiz.lecon_id ? 'Cours' : 'Autres';
  }

  libelleNiveau(niveau: string): string {
    const libelles: Record<string, string> = {
      FACILE: 'Facile',
      DEBUTANT: 'Débutant',
      INTERMEDIAIRE: 'Intermédiaire',
      MOYEN: 'Intermédiaire',
      DIFFICILE: 'Difficile',
      AVANCE: 'Avancé',
    };
    return libelles[niveau.toUpperCase()] ?? niveau;
  }

  libelleStatut(statut: string): string {
    const libelles: Record<string, string> = {
      PUBLIE: 'Publié',
      BROUILLON: 'Brouillon',
      SOUMIS_N1: 'En attente de validation',
      VALIDE_N1: 'Validé · prêt à publier',
      PLANIFIE: 'Publication programmée',
      ARCHIVE: 'Archivé',
    };
    return libelles[statut.toUpperCase()] ?? statut;
  }

  sourceQuiz(quiz: Quiz): string {
    const courseId = this.idCoursQuiz(quiz);
    if (courseId) {
      return this.cours.find((course) => course.id === courseId)?.titre ?? 'Consigne associée';
    }
    return quiz.lecon_id ? 'Leçon associée' : 'Aucune source';
  }

  ouvrirQuiz(quiz: Quiz): void {
    this.quizSelectionne = quiz;
  }

  demanderPlanificationQuiz(quiz: Quiz): void {
    this.planificationQuizDemandee.emit(quiz);
    this.erreur = '';
    this.message = '';
  }

  demanderExportDetailQcm(quiz: Quiz): void {
    this.exportDetailQcmDemandee.emit(quiz);
  }

  get coursCompatiblesPourDuplication(): Course[] {
    const source = this.cours.find((course) => course.id === this.quizADupliquer?.cours_id);
    if (!source) return [];
    return this.cours.filter(
      (course) =>
        course.statut !== 'ARCHIVE' &&
        course.processus_id === source.processus_id &&
        course.ligne_id === source.ligne_id &&
        course.plan_id === source.plan_id &&
        course.fonction_id === source.fonction_id,
    );
  }

  ouvrirDuplicationQuiz(quiz: Quiz): void {
    if (this.estBanqueDeQuestions(quiz) || !quiz.cours_id) return;
    this.quizADupliquer = quiz;
    this.coursCibleDuplicationId = '';
    this.erreur = '';
    this.message = '';
  }

  fermerDuplicationQuiz(): void {
    if (this.duplicationEnCours) return;
    this.quizADupliquer = null;
    this.coursCibleDuplicationId = '';
  }

  confirmerDuplicationQuiz(): void {
    const quiz = this.quizADupliquer;
    const courseId = this.coursCibleDuplicationId;
    if (!quiz || !courseId || this.duplicationEnCours) return;
    this.duplicationEnCours = true;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .dupliquerVers(quiz.id, courseId)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.duplicationEnCours = false;
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (duplicated) => {
          this.quizs = [duplicated, ...this.quizs];
          this.quizADupliquer = null;
          this.coursCibleDuplicationId = '';
          this.message = 'Le QCM a été dupliqué dans les consignes sélectionnées.';
          this.quizsModifies.emit();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'La duplication prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de dupliquer ce QCM.';
        },
      });
  }

  publierQuiz(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade.publish(quiz.id).subscribe({
      next: (published) => {
        this.quizs = this.quizs.map((item) => (item.id === published.id ? published : item));
        this.quizSelectionne = published;
        this.message = 'Le QCM est publié.';
        const courseId = this.idCoursQuiz(published);
        this.quizPublieConfirmation = {
          titre: published.titre,
          coursTitre:
            courseId === this.coursContextuelId
              ? this.coursContextuelTitre
              : this.cours.find((course) => course.id === courseId)?.titre ?? null,
        };
        this.quizsModifies.emit();
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de publier le QCM.';
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  fermerConfirmationPublication(): void {
    this.quizPublieConfirmation = null;
  }

  depublierQuiz(quiz: Quiz): void {
    if (quiz.statut !== 'PUBLIE' || this.actionQuizEnCours === quiz.id) return;
    this.quizADepublier = quiz;
  }

  annulerDepublicationQuiz(): void {
    if (this.actionQuizEnCours) return;
    this.quizADepublier = null;
  }

  confirmerDepublicationQuiz(): void {
    const quiz = this.quizADepublier;
    if (!quiz || quiz.statut !== 'PUBLIE' || this.actionQuizEnCours === quiz.id) return;
    this.quizADepublier = null;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .unpublish(quiz.id)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
        next: (unpublished) => {
          this.quizs = this.quizs.map((item) => (item.id === unpublished.id ? unpublished : item));
          if (this.quizSelectionne?.id === unpublished.id) this.quizSelectionne = unpublished;
          this.message =
            'Le QCM a été dépublié. Les consignes associées sont aussi dépubliées s’il ne reste aucun autre QCM publié.';
          this.quizsModifies.emit();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'La dépublication prend trop de temps.') ||
            error.error?.detail ||
            'Impossible de dépublier le QCM.';
        },
      });
  }

  supprimerQuiz(quiz: Quiz): void {
    if (!this.peutGererQuiz(quiz)) return;
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade
      .delete(quiz.id)
      .pipe(
        timeout({ first: 30_000 }),
        take(1),
        finalize(() => {
          this.actionQuizEnCours = null;
          this.changeDetector.markForCheck();
        }),
      )
      .subscribe({
      next: () => {
        this.quizs = this.quizs.filter((item) => item.id !== quiz.id);
        if (this.quizIdEnCours === quiz.id) {
          this.quizIdEnCours = null;
          this.editeurOuvert = false;
          this.questions = [];
          this.quizSettings = this.nouveauxParametresQuiz();
        }
        if (this.quizSelectionne?.id === quiz.id) this.quizSelectionne = null;
        this.message = 'Le QCM a été supprimé.';
        this.quizsModifies.emit();
      },
      error: (error) => {
        this.erreur =
          (error.name === 'TimeoutError' && 'La suppression prend trop de temps.') ||
          error.error?.detail ||
          'Impossible de supprimer le brouillon du QCM.';
      },
      });
  }

  fermerQuiz(): void {
    this.quizSelectionne = null;
  }

  libelleTypeQuestion(type: string): string {
    const libelles: Record<string, string> = {
      QCM: 'Choix multiple',
      VRAI_FAUX: 'Vrai ou faux',
      REPONSE_COURTE: 'Réponse courte',
    };
    return libelles[type] ?? type;
  }

  libelleReponse(question: Quiz['questions'][number]): string {
    const optionsCorrectes = (question.options ?? [])
      .filter((option) => question.correctOptionIds?.includes(option.id))
      .map((option) => option.label)
      .filter(Boolean);
    if (optionsCorrectes.length) return optionsCorrectes.join(', ');

    if (question.correctAnswer?.trim()) return question.correctAnswer;

    if (Array.isArray(question.reponse_correcte)) {
      return question.reponse_correcte.join(', ') || 'Non renseignée';
    }
    return question.reponse_correcte || 'Non renseignée';
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
  }

  getStatutClass(statut: string): string {
    switch (statut) {
      case 'PUBLIE':
        return 'bg-[#DFF7E5] text-[#1E1E1E]';
      default:
        return 'bg-[#EEF3EF] text-[#3E4D47]';
    }
  }
}
