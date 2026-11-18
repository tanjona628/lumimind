import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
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

interface QuestionBanqueEntry {
  key: string;
  question: AssessmentQuestionDraft;
  moduleTitle?: string;
}

const TYPES_QUESTION_SUPPORTES: AssessmentQuestionType[] = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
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
  imports: [CommonModule, FormsModule, QuizEditorComponent],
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
  @Input() coursContextuelId: string | null = null;
  @Input() coursContextuelTitre: string | null = null;
  @Input() coursModules: CourseModule[] = [];
  @Input() modePage: 'banque' | 'quiz' = 'banque';
  @Input() demarrerCreationQuizInitiale = false;
  @Input() titreQuizInitial = '';
  @Input() titreIntroductionQuizInitial = '';
  private readonly changeDetector: ChangeDetectorRef;

  constructor(
    private readonly quizFacade: QuizFacade,
    private readonly questionEditor: AssessmentQuestionEditorService,
    changeDetector: ChangeDetectorRef,
  ) {
    this.changeDetector = changeDetector;
    this.quizFacade.getCourses().subscribe({
      next: (courses) => (this.cours = courses),
      error: () => (this.erreurChargement = 'Impossible de charger les cours.'),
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
  editeurOuvert = false;
  quizIdEnCours: string | null = null;
  actionQuizEnCours: string | null = null;
  chargementQuiz = true;
  erreur = '';
  erreurChargement = '';
  message = '';
  sauvegardeEnCours = false;
  ongletEditeur: 'questions' | 'parametres' = 'questions';
  quizCreationModuleId: string | null = null;
  creationQuizCoursOuverte = false;
  questionBanqueSelectionnees = new Map<string, AssessmentQuestionDraft>();
  private creationQuizDemandee = false;
  quizSettings: QuizEditorSettings = this.nouveauxParametresQuiz();
  questions: AssessmentQuestionDraft[] = [];
  processusOptions: ParametrageOption[] = [];
  recherche = '';
  filtreActif = 'Tous';
  modulesOuverts = new Set<string>();
  moduleGenerationId: string | null = null;
  moduleGenerationTitle = '';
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
    { value: 'TRUE_FALSE', label: 'Vrai ou faux' },
    { value: 'FILL_IN_THE_BLANK', label: 'Texte à trous' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'LONG_TEXT', label: 'Réponse développée' },
  ];
  readonly typesQuestionIA: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'TRUE_FALSE', label: 'Vrai ou faux' },
    { value: 'FILL_IN_THE_BLANK', label: 'Texte à trous' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'LONG_TEXT', label: 'Réponse développée' },
  ];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['coursModules']) {
      const previousIds = new Set(
        ((changes['coursModules'].previousValue as CourseModule[] | undefined) ?? [])
          .map((module) => module.id),
      );
      for (const module of this.coursModules) {
        if (!previousIds.has(module.id)) this.modulesOuverts.add(module.id);
      }
    }
    if (changes['demarrerCreationQuizInitiale']?.currentValue) {
      this.creationQuizDemandee = true;
    }
    this.ouvrirCreationQuizDemandee();
  }

  get filtres(): string[] {
    return ['Tous', 'Cours', 'Autres', ...this.processusOptions.map((option) => option.label)];
  }

  get nombreQuestionsFiltres(): number {
    const quizs = this.coursContextuelId
      ? this.modePage === 'quiz'
        ? this.quizsDuCours()
        : this.quizs.filter(
            (quiz) =>
              this.idCoursQuiz(quiz) === this.coursContextuelId &&
              this.idModuleQuiz(quiz) !== null,
          )
      : this.quizsFiltres;
    return quizs.reduce((total, quiz) => total + quiz.questions.length, 0);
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
          error.error?.detail ?? 'Impossible de charger les quiz enregistrés.';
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
      durationMinutes: 20,
      attemptsAllowed: 1,
      passingGrade: 50,
      gradingMethod: 'HIGHEST',
      scoreMode: 'CUSTOM',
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
        this.erreur = 'Aucune banque de questions n’est encore disponible pour ce cours.';
        return;
      }
      this.creationQuizDemandee = false;
      this.ouvrirCreationQuizPourCours();
      return;
    }
    const module = this.coursModules.find((item) => this.nombreQuestionsDuModule(item.id) > 0);
    if (!module) {
      this.creationQuizDemandee = false;
      this.erreur = 'Aucune question n’est encore associée aux modules de ce cours.';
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
    this.questionBanqueSelectionnees.clear();
    this.editeurOuvert = true;
    this.erreur = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.quizIdEnCours = null;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...(this.coursContextuelId
        ? {
            title: moduleId
              ? `Banque · ${this.titreModule(moduleId)}`
              : this.nomQuizDuCours,
            description: this.titreIntroductionQuizInitial.trim(),
            courseId: this.coursContextuelId,
            moduleId: (moduleId || this.coursModules[0]?.id) ?? '',
          }
        : {}),
    };
    this.questions = [];
    if (moduleId) {
      this.modulesOuverts.add(moduleId);
      this.ajouterQuestion();
    }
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
        this.idModuleQuiz(quiz) === null,
    );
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
    this.quizCreationModuleId = moduleId;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.quizIdEnCours = null;
    this.editeurOuvert = false;
    this.erreur = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: `Quiz · ${this.titreModule(moduleId)}`,
      courseId: this.coursContextuelId ?? '',
      moduleId,
    };
  }

  private ouvrirCreationQuizPourCours(): void {
    if (!this.coursContextuelId || !this.questionsDisponiblesDuCours().length) return;
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = true;
    this.questionBanqueSelectionnees.clear();
    this.quizIdEnCours = null;
    this.quizSelectionne = null;
    this.editeurOuvert = false;
    this.erreur = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.questions = [];
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      title: this.titreQuizInitial.trim() || `Quiz · ${this.coursContextuelTitre ?? 'Cours'}`,
      description: this.titreIntroductionQuizInitial.trim(),
      courseId: this.coursContextuelId,
      moduleId: '',
    };
  }

  fermerCreationQuizDepuisBanque(): void {
    this.quizCreationModuleId = null;
    this.creationQuizCoursOuverte = false;
    this.questionBanqueSelectionnees.clear();
    this.questions = [];
    this.erreur = '';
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
  }

  private copierQuestionPourQuiz(question: AssessmentQuestionDraft): AssessmentQuestionDraft {
    const id = this.nouvelIdentifiant('question');
    const options = question.options.map((option, index) => ({
      ...option,
      id: `${id}-option-${index + 1}`,
    }));
    const optionIds = new Map(question.options.map((option, index) => [option.id, options[index].id]));
    const matrixRows = question.matrixRows.map((row, index) => ({
      ...row,
      id: `${id}-row-${index + 1}`,
    }));
    const matrixColumns = question.matrixColumns.map((column, index) => ({
      ...column,
      id: `${id}-column-${index + 1}`,
    }));
    const rowIds = new Map(question.matrixRows.map((row, index) => [row.id, matrixRows[index].id]));
    const columnIds = new Map(
      question.matrixColumns.map((column, index) => [column.id, matrixColumns[index].id]),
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
      correctOptionIds: question.correctOptionIds
        .map((optionId) => optionIds.get(optionId))
        .filter((optionId): optionId is string => !!optionId),
      source: question.source ? { ...question.source } : null,
    };
  }

  private nouvelIdentifiant(prefix: string): string {
    return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
  }

  ouvrirGenerationIA(module: CourseModule): void {
    this.moduleGenerationId = module.id;
    this.moduleGenerationTitle = module.titre;
    this.generationNombreQuestions = 5;
    this.generationDifficulte = 'INTERMEDIAIRE';
    this.generationTypesQuestion = ['SINGLE_CHOICE', 'TRUE_FALSE'];
    this.generationErreur = '';
  }

  fermerGenerationIA(): void {
    if (this.generationEnCours) return;
    this.moduleGenerationId = null;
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
            moduleId,
          };
          this.questions = draft.questions.map((question) => ({
            ...question,
            options: question.options.map((option) => ({ ...option })),
            matrixRows: question.matrixRows.map((row) => ({ ...row })),
            matrixColumns: question.matrixColumns.map((column) => ({ ...column })),
            correctMatrix: { ...question.correctMatrix },
            correctOptionIds: [...question.correctOptionIds],
            source: question.source ? { ...question.source } : null,
          }));
          this.moduleGenerationId = null;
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
            'Impossible de générer un quiz pour ce module.';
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
    return `quiz-${nomCours || 'cours'}`;
  }

  modifierQuiz(quiz: Quiz): void {
    if (quiz.statut !== 'BROUILLON') return;
    const questions = this.quizFacade.toDraftQuestions(
      quiz,
      TYPES_QUESTION_SUPPORTES,
    );
    if (!questions) {
      this.erreur = 'Ce quiz contient un ancien type de question qui ne peut pas être modifié ici.';
      return;
    }

    const settings = quiz.settings ?? {};
    this.quizIdEnCours = quiz.id;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...settings,
      title: settings.title ?? quiz.titre,
      description: settings.description ?? quiz.description ?? '',
      courseId: this.coursContextuelId ?? settings.courseId ?? quiz.cours_id ?? '',
      moduleId: settings.moduleId ?? quiz.module_id ?? '',
      language: settings.language ?? quiz.langue,
      difficulty: settings.difficulty ?? quiz.niveau,
      durationMinutes: settings.durationMinutes ?? quiz.duree_minutes ?? null,
    };
    this.questions = questions;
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
      case 'add-question':
        this.ajouterQuestion(action.questionType);
        break;
      case 'delete-question':
        this.supprimerQuestion(action.index);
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
        'Quiz de validation sur les règles élémentaires de sécurité. Répondez à chaque question sans rédaction libre.',
      courseId: this.coursContextuelId ?? this.cours[0]?.id ?? '',
      moduleId: this.quizSettings.moduleId || this.coursModules[0]?.id || '',
      durationMinutes: 8,
      attemptsAllowed: 2,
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
      settings: { ...this.quizSettings },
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

  preparerBrouillon(): void {
    this.message = '';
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
      !this.quizSettings.moduleId
    ) {
      this.erreur = 'Sélectionnez un module pour ce quiz.';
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
        question.type === 'TRUE_FALSE' ||
        question.type === 'DROPDOWN';
      if (
        (choixObligatoires &&
          (question.options.length < 2 ||
            question.options.some((option) => !option.label.trim()) ||
            question.correctOptionIds.length === 0)) ||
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
        'Complétez les choix et indiquez au moins une bonne réponse pour chaque question à choix.';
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
          this.quizs = [quiz, ...this.quizs.filter((item) => item.id !== quiz.id)];
          this.editeurOuvert = false;
          if (this.quizCreationModuleId) {
            this.quizCreationModuleId = null;
            this.questionBanqueSelectionnees.clear();
          }
          if (this.creationQuizCoursOuverte) {
            this.creationQuizCoursOuverte = false;
            this.questionBanqueSelectionnees.clear();
          }
          this.quizIdEnCours = quiz.id;
          this.message = 'Le quiz a été enregistré en brouillon.';
          this.quizsModifies.emit();
        },
        error: (error) => {
          this.erreur =
            (error.name === 'TimeoutError' && 'L’enregistrement prend trop de temps.') ||
            error.error?.detail ||
            'Impossible d’enregistrer le brouillon du quiz.';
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
      return this.cours.find((course) => course.id === courseId)?.titre ?? 'Cours associé';
    }
    return quiz.lecon_id ? 'Leçon associée' : 'Aucune source';
  }

  ouvrirQuiz(quiz: Quiz): void {
    this.quizSelectionne = quiz;
    this.erreur = '';
    this.message = '';
  }

  publierQuiz(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade.publish(quiz.id).subscribe({
      next: (published) => {
        this.quizs = this.quizs.map((item) => (item.id === published.id ? published : item));
        this.quizSelectionne = published;
        this.message = 'Le quiz est publié.';
        this.actionQuizEnCours = null;
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de publier le quiz.';
        this.actionQuizEnCours = null;
      },
    });
  }

  soumettreQuizPourValidation(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.quizFacade.submitForValidation(quiz.id).subscribe({
      next: (submitted) => {
        this.quizs = this.quizs.map((item) => (item.id === submitted.id ? submitted : item));
        if (this.quizSelectionne?.id === submitted.id) {
          this.quizSelectionne = submitted;
        }
        this.message = 'Le quiz a été soumis à la validation.';
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de soumettre le quiz à la validation.';
        this.actionQuizEnCours = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  supprimerQuiz(quiz: Quiz): void {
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
        this.message = 'Le brouillon du quiz a été supprimé.';
        this.quizsModifies.emit();
      },
      error: (error) => {
        this.erreur =
          (error.name === 'TimeoutError' && 'La suppression prend trop de temps.') ||
          error.error?.detail ||
          'Impossible de supprimer le brouillon du quiz.';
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
