import { ChangeDetectorRef, Directive, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { take } from 'rxjs';
import type {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
  ParametrageOption,
  Quiz,
  QuizEditorSettings,
  QuizGenerationRequest,
} from '../../../../services/api/api.services';
import { QuizFacade } from '../quiz.facade';
import { AssessmentQuestionEditorService } from '../../shared/assessment-question-editor.service';
import type { QuizEditorComponent } from '../editor/quiz-editor.component';
import type { QuizModuleBankGroup } from '../contextual-bank/quiz-contextual-bank.component';
import type { QuestionBanqueEntry } from '../domain/quiz-question-copy';
import type { RetourSelectionApresCreation } from './quiz-page.types';

@Directive()
export abstract class QuizPageState implements OnChanges {
  abstract retourCours: EventEmitter<void>;
  abstract quizsModifies: EventEmitter<void>;
  abstract planificationQuizDemandee: EventEmitter<Quiz>;
  abstract exportDetailQcmDemandee: EventEmitter<Quiz>;
  abstract demandeCreationQuizDepuisBanque: EventEmitter<void>;
  abstract banqueQuestionsDemandee: EventEmitter<void>;
  abstract coursContextuelId: string | null;
  abstract coursContextuelTitre: string | null;
  abstract coursModules: CourseModule[];
  abstract banqueQuestionsParModule: boolean;
  abstract modePage: 'banque' | 'quiz';
  abstract peutExporterDetailQcm: boolean;
  abstract exportDetailQcmId: string | null;
  abstract erreurExportDetail: string;
  abstract demarrerCreationQuizInitiale: boolean;
  abstract titreQuizInitial: string;
  abstract titreIntroductionQuizInitial: string;
  protected quizEditor?: QuizEditorComponent;
  protected readonly changeDetector: ChangeDetectorRef;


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
  quizCreationModuleId: string | null = null;
  creationQuizCoursOuverte = false;
  editionTitreQuizOuverte = false;
  questionBanqueSelectionnees = new Map<string, AssessmentQuestionDraft>();
  questionsHorsBanqueSelectionnees: AssessmentQuestionDraft[] = [];
  protected creationQuizDemandee = false;
  protected retourSelectionApresCreation: RetourSelectionApresCreation | null = null;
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

  constructor(
    protected readonly quizFacade: QuizFacade,
    protected readonly questionEditor: AssessmentQuestionEditorService,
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

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['coursContextuelId'] || changes['modePage']) {
      this.quizProgressionTerminee = false;
    }
    if (changes['demarrerCreationQuizInitiale']?.currentValue) {
      this.creationQuizDemandee = true;
    }
    this.ouvrirCreationQuizDemandee();
  }

  protected nouveauxParametresQuiz(): QuizEditorSettings {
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

  abstract chargerQuiz(): void;
  protected abstract ouvrirCreationQuizDemandee(): void;
}
