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
import { finalize, take, timeout } from 'rxjs';
import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  ApiService,
  Course,
  CourseModule,
  ParametrageOption,
  Quiz,
  QuizGenerationRequest,
  QuizEditorSettings,
} from '../../../services/api/api.services';
import { QuizEditorComponent, QuizEditorAction } from './editor/quiz-editor.component';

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
  @Input() titreQuizInitial = '';
  @Input() titreIntroductionQuizInitial = '';
  private readonly changeDetector: ChangeDetectorRef;

  constructor(
    private readonly api: ApiService,
    changeDetector: ChangeDetectorRef,
  ) {
    this.changeDetector = changeDetector;
    this.api.getCourses().subscribe({
      next: (courses) => (this.cours = courses),
      error: () => (this.erreurChargement = 'Impossible de charger les cours.'),
    });
    this.api.getProcessus().subscribe({
      next: (options) => (this.processusOptions = options),
      error: () => (this.erreurChargement = 'Impossible de charger les catégories.'),
    });
    this.api.getQuizGenerationConfig().pipe(take(1)).subscribe({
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
  generationModele = 'openai/gpt-oss-20b';
  generationErreur = '';
  readonly typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [
    { value: 'SINGLE_CHOICE', label: 'Choix unique' },
    { value: 'MULTIPLE_CHOICE', label: 'Choix multiples' },
    { value: 'TRUE_FALSE', label: 'Vrai / faux' },
    { value: 'SHORT_TEXT', label: 'Réponse courte' },
    { value: 'LONG_TEXT', label: 'Réponse développée' },
    { value: 'NUMERIC', label: 'Réponse numérique' },
    { value: 'RATING', label: 'Échelle de notation' },
    { value: 'NPS', label: 'Recommandation (NPS)' },
    { value: 'DATE', label: 'Date' },
    { value: 'DROPDOWN', label: 'Liste déroulante' },
    { value: 'RANKING', label: 'Classement' },
    { value: 'MATRIX', label: 'Matrice' },
  ];

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['coursModules']) return;
    const previousIds = new Set(
      ((changes['coursModules'].previousValue as CourseModule[] | undefined) ?? [])
        .map((module) => module.id),
    );
    for (const module of this.coursModules) {
      if (!previousIds.has(module.id)) this.modulesOuverts.add(module.id);
    }
  }

  get filtres(): string[] {
    return ['Tous', 'Cours', 'Autres', ...this.processusOptions.map((option) => option.label)];
  }

  get nombreQuestionsFiltres(): number {
    return this.quizsFiltres.reduce((total, quiz) => total + quiz.questions.length, 0);
  }

  chargerQuiz(): void {
    this.chargementQuiz = true;
    this.erreurChargement = '';
    this.api.getQuizzes().subscribe({
      next: (quizs) => {
        this.quizs = quizs;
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
        this.changeDetector.markForCheck();
      },
    });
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
      shuffleQuestions: false,
      shuffleAnswers: true,
      oneQuestionPerPage: false,
      showFeedback: true,
      availableFrom: '',
      availableUntil: '',
    };
  }

  private questionVide(type: AssessmentQuestionType = 'SINGLE_CHOICE'): AssessmentQuestionDraft {
    const id = `question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const options =
      type === 'TRUE_FALSE'
        ? [
            { id: `${id}-true`, label: 'Vrai', score: 1 },
            { id: `${id}-false`, label: 'Faux', score: 0 },
          ]
        : type === 'SINGLE_CHOICE' ||
            type === 'MULTIPLE_CHOICE' ||
            type === 'DROPDOWN' ||
            type === 'RANKING'
          ? [
              { id: `${id}-a`, label: '', score: 0 },
              { id: `${id}-b`, label: '', score: 0 },
            ]
          : [];
    return {
      id,
      type,
      title: '',
      description: '',
      required: true,
      points: 1,
      options,
      matrixRows:
        type === 'MATRIX'
          ? [
              { id: `${id}-row-a`, label: '' },
              { id: `${id}-row-b`, label: '' },
            ]
          : [],
      matrixColumns:
        type === 'MATRIX'
          ? [
              { id: `${id}-column-a`, label: '' },
              { id: `${id}-column-b`, label: '' },
            ]
          : [],
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      minimum: type === 'RATING' ? 1 : type === 'NPS' || type === 'NUMERIC' ? 0 : undefined,
      maximum:
        type === 'RATING' ? 5 : type === 'NPS' ? 10 : type === 'NUMERIC' ? 100 : undefined,
      showIfQuestionId: '',
      showIfValue: '',
    };
  }

  nouveauQuiz(moduleId = ''): void {
    this.editeurOuvert = true;
    this.erreur = '';
    this.message = '';
    this.ongletEditeur = 'questions';
    this.quizIdEnCours = null;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...(this.coursContextuelId
        ? {
            title: this.nomQuizDuCours,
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
    return this.quizsFiltres.filter((quiz) => quiz.module_id === moduleId);
  }

  nombreQuestionsDuModule(moduleId: string): number {
    return this.quizsDuModule(moduleId).reduce(
      (total, quiz) => total + quiz.questions.length,
      0,
    );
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
    if (!this.generationTypesQuestion.length) {
      this.generationErreur = 'Sélectionnez au moins un type de question.';
      return;
    }

    const moduleId = this.moduleGenerationId;
    this.generationEnCours = true;
    this.generationErreur = '';
    this.api
      .generateQuiz({
        cours_id: this.coursContextuelId,
        module_id: moduleId,
        titre: `Quiz · ${this.moduleGenerationTitle}`,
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
    const typeLegacy: Record<string, AssessmentQuestionType> = {
      QCM: 'SINGLE_CHOICE',
      VRAI_FAUX: 'TRUE_FALSE',
      REPONSE_COURTE: 'SHORT_TEXT',
    };
    const questions = quiz.questions.map((question, index): AssessmentQuestionDraft | null => {
      const type = question.type ?? typeLegacy[question.type_question];
      if (!type || !this.typesQuestion.some((item) => item.value === type)) return null;
      const options =
        question.type && question.options
          ? question.options.map((option) => ({ ...option }))
          : question.propositions.map((label, optionIndex) => ({
              id: `${question.id ?? `legacy-${index}`}-option-${optionIndex}`,
              label,
              score: 0,
            }));
      const legacyCorrect = Array.isArray(question.reponse_correcte)
        ? question.reponse_correcte
        : question.reponse_correcte
          ? [question.reponse_correcte]
          : [];
      return {
        id: question.id ?? `legacy-question-${index}`,
        type,
        title: question.title ?? question.enonce,
        description: question.description ?? '',
        required: question.required ?? true,
        points: question.points,
        options,
        matrixRows: question.matrixRows?.map((item) => ({ ...item })) ?? [],
        matrixColumns: question.matrixColumns?.map((item) => ({ ...item })) ?? [],
        correctOptionIds:
          question.correctOptionIds ??
          options.filter((option) => legacyCorrect.includes(option.label)).map((option) => option.id),
        correctAnswer:
          question.correctAnswer ??
          (type === 'SHORT_TEXT' && typeof question.reponse_correcte === 'string'
            ? question.reponse_correcte
            : ''),
        feedbackCorrect: question.feedbackCorrect ?? '',
        feedbackIncorrect: question.feedbackIncorrect ?? '',
        minimum: question.minimum,
        maximum: question.maximum,
        showIfQuestionId: question.showIfQuestionId ?? '',
        showIfValue: question.showIfValue ?? '',
        source: question.source ? { ...question.source } : null,
      };
    });
    if (questions.some((question) => question === null)) {
      this.erreur = 'Ce quiz contient un ancien type de question qui ne peut pas être modifié ici.';
      return;
    }

    const settings = quiz.settings ?? {};
    this.quizIdEnCours = quiz.id;
    this.quizSettings = {
      ...this.nouveauxParametresQuiz(),
      ...settings,
      title: this.coursContextuelId ? this.nomQuizDuCours : settings.title ?? quiz.titre,
      description: settings.description ?? quiz.description ?? '',
      courseId: this.coursContextuelId ?? settings.courseId ?? quiz.cours_id ?? '',
      moduleId: settings.moduleId ?? quiz.module_id ?? '',
      language: settings.language ?? quiz.langue,
      difficulty: settings.difficulty ?? quiz.niveau,
      durationMinutes: settings.durationMinutes ?? quiz.duree_minutes ?? null,
    };
    this.questions = questions.filter(
      (question): question is AssessmentQuestionDraft => question !== null,
    );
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
    this.questions.push(this.questionVide(type));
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

    const first = this.questionVide('SINGLE_CHOICE');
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

    const second = this.questionVide('TRUE_FALSE');
    second.title = 'Une consigne de sécurité peut être levée seulement par la personne qui l’a déposée.';
    second.points = 2;
    second.correctOptionIds = [`${second.id}-true`];
    second.feedbackCorrect = 'Correct. La consignation ne doit être levée que par la personne responsable.';

    const third = this.questionVide('MULTIPLE_CHOICE');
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

    const fourth = this.questionVide('SINGLE_CHOICE');
    fourth.title = 'Quel signal indique une situation d’urgence ?';
    fourth.points = 2;
    fourth.options = [
      { id: `${fourth.id}-a`, label: 'Signal sonore d’alarme', score: 1 },
      { id: `${fourth.id}-b`, label: 'Un simple message verbal', score: 0 },
      { id: `${fourth.id}-c`, label: 'Une pause de quelques secondes', score: 0 },
    ];
    fourth.correctOptionIds = [`${fourth.id}-a`];

    const fifth = this.questionVide('TRUE_FALSE');
    fifth.title = 'Le port d’une écharpe de sécurité est obligatoire lors d’un déplacement en zone de circulation.';
    fifth.points = 1;
    fifth.correctOptionIds = [`${fifth.id}-true`];

    this.questions = [first, second, third, fourth, fifth];
    this.erreur = '';
  }

  supprimerQuestion(index: number): void {
    this.questions.splice(index, 1);
  }

  changerTypeQuestion(question: AssessmentQuestionDraft): void {
    const replacement = this.questionVide(question.type);
    question.options = replacement.options;
    question.matrixRows = replacement.matrixRows;
    question.matrixColumns = replacement.matrixColumns;
    question.correctOptionIds = [];
    question.correctAnswer = '';
    question.minimum = replacement.minimum;
    question.maximum = replacement.maximum;
  }

  ajouterElementMatrice(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.push({ id: `${question.id}-${axis}-${Date.now()}`, label: '' });
  }

  supprimerElementMatrice(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.splice(index, 1);
  }

  deplacerOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= question.options.length) return;
    [question.options[index], question.options[destination]] = [
      question.options[destination],
      question.options[index],
    ];
  }

  ajouterOption(question: AssessmentQuestionDraft): void {
    question.options.push({
      id: `${question.id}-option-${Date.now()}`,
      label: '',
      score: 0,
    });
  }

  supprimerOption(question: AssessmentQuestionDraft, index: number): void {
    const [removed] = question.options.splice(index, 1);
    question.correctOptionIds = question.correctOptionIds.filter((id) => id !== removed?.id);
  }

  basculerBonneReponse(question: AssessmentQuestionDraft, optionId: string): void {
    if (question.correctOptionIds.includes(optionId)) {
      question.correctOptionIds = question.correctOptionIds.filter((id) => id !== optionId);
    } else if (
      question.type === 'SINGLE_CHOICE' ||
      question.type === 'TRUE_FALSE' ||
      question.type === 'DROPDOWN'
    ) {
      question.correctOptionIds = [optionId];
    } else {
      question.correctOptionIds = [...question.correctOptionIds, optionId];
    }
  }

  deplacerQuestion(index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= this.questions.length) return;
    [this.questions[index], this.questions[destination]] = [
      this.questions[destination],
      this.questions[index],
    ];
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
        correctOptionIds: [...question.correctOptionIds],
      })),
    };
  }

  preparerBrouillon(): void {
    this.message = '';
    if (this.coursContextuelId) {
      this.quizSettings.title = this.nomQuizDuCours;
      this.quizSettings.courseId = this.coursContextuelId;
    }
    if (this.coursContextuelId && !this.quizSettings.moduleId) {
      this.erreur = 'Sélectionnez un module pour ce quiz.';
      return;
    }
    if (
      !this.quizSettings.title.trim() ||
      this.questions.length === 0 ||
      this.questions.some((question) => !question.title.trim())
    ) {
      this.erreur =
        'Renseignez un titre, au moins une question et chaque énoncé.';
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
            [...question.matrixRows, ...question.matrixColumns].some((item) => !item.label.trim()))) ||
        (['RATING', 'NPS', 'NUMERIC'].includes(question.type) &&
          (question.minimum === undefined ||
            question.maximum === undefined ||
            question.minimum >= question.maximum)) ||
        (['SHORT_TEXT', 'NUMERIC'].includes(question.type) && !question.correctAnswer.trim()) ||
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
    const save = this.quizIdEnCours
      ? this.api.updateQuiz(this.quizIdEnCours, this.payloadQuiz)
      : this.api.createAssessmentQuiz(this.payloadQuiz);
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
      if (this.coursContextuelId && quiz.cours_id !== this.coursContextuelId) return false;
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
    return quiz.cours_id || quiz.lecon_id ? 'Cours' : 'Autres';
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
      ARCHIVE: 'Archivé',
    };
    return libelles[statut.toUpperCase()] ?? statut;
  }

  sourceQuiz(quiz: Quiz): string {
    if (quiz.cours_id) {
      return this.cours.find((course) => course.id === quiz.cours_id)?.titre ?? 'Cours associé';
    }
    return quiz.lecon_id ? 'Leçon associée' : 'Aucune source';
  }

  ouvrirQuiz(quiz: Quiz): void {
    this.quizSelectionne = quiz;
  }

  publierQuiz(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.api.publishQuiz(quiz.id).subscribe({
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
    this.api.submitQuizForValidation(quiz.id).subscribe({
      next: (submitted) => {
        this.quizs = this.quizs.map((item) => (item.id === submitted.id ? submitted : item));
        this.message = 'Le quiz a été soumis à la validation.';
        this.actionQuizEnCours = null;
      },
      error: (error) => {
        this.erreur = error.error?.detail ?? 'Impossible de soumettre le quiz à la validation.';
        this.actionQuizEnCours = null;
      },
    });
  }

  supprimerQuiz(quiz: Quiz): void {
    this.actionQuizEnCours = quiz.id;
    this.erreur = '';
    this.message = '';
    this.api
      .deleteQuiz(quiz.id)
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
