import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange, SimpleChanges } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService, CourseModule, Quiz } from '../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { QuizFacade } from './quiz.facade';
import { QuizPage } from './quiz.page';

describe('QuizPage', () => {
  let component: QuizPage;
  let quiz: Quiz;

  beforeEach(() => {
    quiz = {
      id: 'quiz-module-1',
      titre: 'Évaluation du module',
      description: '',
      cours_id: 'course-1',
      module_id: 'module-1',
      questions: Array.from({ length: 10 }, (_, index) => ({
        id: `question-${index + 1}`,
        enonce: `Question numéro ${index + 1}`,
        type_question: 'QCM',
        propositions: [`Choix ${index + 1}A`, `Choix ${index + 1}B`],
        points: 1,
      })),
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
    };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
    };
    component = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
  });

  it('propose seulement les types de questions courants et explicites', () => {
    expect(component.typesQuestion.map((type) => type.value)).toEqual([
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
      'FILL_IN_THE_BLANK',
      'SHORT_TEXT',
      'LONG_TEXT',
    ]);
  });

  it('propose les types de questions compatibles pour la génération IA', () => {
    expect(component.typesQuestionIA.map((type) => type.value)).toEqual([
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
      'FILL_IN_THE_BLANK',
      'SHORT_TEXT',
      'LONG_TEXT',
    ]);
  });

  it('supprime au chargement les brouillons sans question uniquement', () => {
    const emptyDraft = { ...quiz, questions: [] };
    const emptySubmitted = { ...emptyDraft, id: 'submitted-quiz', statut: 'SOUMIS_N1' as const };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([emptyDraft, emptySubmitted])),
      deleteQuiz: vi.fn(() => of(undefined)),
    };

    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

    expect(api.deleteQuiz).toHaveBeenCalledOnce();
    expect(api.deleteQuiz).toHaveBeenCalledWith(emptyDraft.id);
    expect(page.quizs.map((item) => item.id)).toEqual(['submitted-quiz']);
  });

  it('refuse plus de dix questions avant d’appeler le générateur', () => {
    component.coursContextuelId = 'course-1';
    component.moduleGenerationId = 'module-1';
    component.generationNombreQuestions = 11;

    component.genererQuizAvecIA();

    expect(component.generationErreur).toBe(
      'Le nombre de questions doit être compris entre 1 et 10.',
    );
  });

  it('ouvre les modules au chargement et compte toutes leurs questions', () => {
    const module = (id: string, titre: string): CourseModule => ({
      id,
      cours_id: 'course-1',
      titre,
      ordre: 1,
      lecons: [],
    });
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      module('module-1', 'Premier module'),
      module('module-2', 'Deuxième module'),
    ];
    component.ngOnChanges({
      coursModules: new SimpleChange([], component.coursModules, true),
    });
    component.quizs = [quiz];

    expect(component.moduleEstOuvert('module-1')).toBe(true);
    expect(component.moduleEstOuvert('module-2')).toBe(true);
    expect(component.nombreQuestionsDuModule('module-1')).toBe(10);
    expect(component.quizsDuModule('module-1')[0].questions.map((question) => question.enonce))
      .toEqual(Array.from({ length: 10 }, (_, index) => `Question numéro ${index + 1}`));
  });

  it('inclut dans la banque un brouillon rattaché via ses paramètres', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];
    component.quizs = [{
      ...quiz,
      id: 'settings-linked-draft',
      cours_id: null,
      module_id: null,
      settings: { courseId: 'course-1', moduleId: 'module-1' },
      questions: [{
        type: 'SHORT_TEXT',
        title: 'Question moderne',
        enonce: '',
        type_question: 'SHORT_TEXT',
        propositions: [],
        points: 1,
      }],
    }];

    expect(component.quizsDuModule('module-1').map((item) => item.id))
      .toEqual(['settings-linked-draft']);
    expect(component.nombreQuestionsDuModule('module-1')).toBe(1);
    expect(component.nombreQuestionsFiltres).toBe(1);
  });

  it('prépare un quiz à partir des questions cochées dans la banque du module', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];
    component.quizs = [quiz];

    component.ouvrirCreationQuizDepuisBanque('module-1');
    const entry = component.questionsDisponiblesDuModule('module-1')[0];
    entry.question.correctOptionIds = [entry.question.options[0].id];

    component.basculerQuestionBanque(entry, true);

    expect(component.quizCreationModuleId).toBe('module-1');
    expect(component.questions).toHaveLength(1);
    expect(component.questions[0].title).toBe(entry.question.title);
    expect(component.libelleReponseBrouillon(entry.question)).toBe(
      entry.question.options[0].label,
    );
    expect(component.questions[0].id).not.toBe(entry.question.id);
    expect(component.questions[0].options[0].id).not.toBe(entry.question.options[0].id);
    expect(quiz.questions[0].id).toBe('question-1');

    component.basculerQuestionBanque(entry, false);

    expect(component.questions).toHaveLength(0);
  });

  it('compose un quiz de cours depuis les banques de plusieurs modules', () => {
    component.modePage = 'quiz';
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
      { id: 'module-2', cours_id: 'course-1', titre: 'Module 2', ordre: 2, lecons: [] },
    ];
    component.quizs = [
      quiz,
      { ...quiz, id: 'bank-module-2', module_id: 'module-2', titre: 'Banque module 2' },
      { ...quiz, id: 'course-quiz', module_id: null, titre: 'Quiz du cours' },
    ];

    component.nouveauQuiz();
    const moduleOneQuestion = component.questionsDisponiblesDuCours()[0];
    const moduleTwoQuestion = component.questionsDisponiblesDuCours().find(
      (entry) => entry.moduleTitle === 'Module 2',
    )!;

    component.basculerQuestionBanque(moduleOneQuestion, true);
    component.basculerQuestionBanque(moduleTwoQuestion, true);

    expect(component.creationQuizCoursOuverte).toBe(true);
    expect(component.quizsDuCours().map((item) => item.id)).toEqual(['course-quiz']);
    expect(component.questions).toHaveLength(2);
    expect(component.quizSettings.courseId).toBe('course-1');
    expect(component.quizSettings.moduleId).toBe('');
  });

  it('garde dans la banque une ancienne banque dont le titre correspond au cours', () => {
    component.coursContextuelId = 'course-1';
    component.coursContextuelTitre = 'Cours complet';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module 1', ordre: 1, lecons: [] },
    ];
    const ancienQuizDeCours = {
      ...quiz,
      id: 'legacy-course-quiz',
      titre: component.nomQuizDuCours,
      module_id: 'module-1',
      questions: quiz.questions.slice(0, 9),
    };
    component.quizs = [quiz, ancienQuizDeCours];

    expect(component.nombreQuestionsDuModule('module-1')).toBe(19);
    expect(component.questionsDisponiblesDuModule('module-1')).toHaveLength(19);
    expect(component.quizsDuCours()).toEqual([]);
  });

  it('réserve la liste des quiz de cours aux quiz sans module', () => {
    component.coursContextuelId = 'course-1';
    component.quizs = [
      quiz,
      { ...quiz, id: 'course-quiz', module_id: null, titre: 'Quiz du cours' },
    ];

    expect(component.quizsDuCours().map((item) => item.id)).toEqual(['course-quiz']);
  });

  it('ouvre le sélecteur split-screen demandé depuis la fiche du cours', () => {
    component.coursContextuelId = 'course-1';
    component.coursModules = [
      { id: 'module-1', cours_id: 'course-1', titre: 'Module sécurité', ordre: 1, lecons: [] },
    ];

    component.ngOnChanges({
      coursModules: new SimpleChange([], component.coursModules, true),
      demarrerCreationQuizInitiale: new SimpleChange(false, true, true),
    } as SimpleChanges);

    expect(component.quizCreationModuleId).toBe('module-1');
  });

  it('supprime un brouillon existant lorsqu’on retire sa dernière question', () => {
    const emptyQuiz = { ...quiz, questions: [] };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      updateQuiz: vi.fn(() => of(emptyQuiz)),
      deleteQuiz: vi.fn(() => of(undefined)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.quizIdEnCours = quiz.id;
    page.quizSettings.moduleId = 'module-1';
    page.questions = [];

    page.preparerBrouillon();

    expect(api.deleteQuiz).toHaveBeenCalledWith(quiz.id);
    expect(api.updateQuiz).not.toHaveBeenCalled();
    expect(page.quizs).toEqual([]);
    expect(page.editeurOuvert).toBe(false);
    expect(page.message).toBe('Le brouillon du quiz a été supprimé.');
  });

  it('soumet un brouillon à la validation et actualise son statut', () => {
    const submittedQuiz = { ...quiz, statut: 'SOUMIS_N1' as const };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      submitQuizForValidation: vi.fn(() => of(submittedQuiz)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.ouvrirQuiz(quiz);

    page.soumettreQuizPourValidation(quiz);

    expect(api.submitQuizForValidation).toHaveBeenCalledWith(quiz.id);
    expect(page.quizs[0].statut).toBe('SOUMIS_N1');
    expect(page.quizSelectionne?.statut).toBe('SOUMIS_N1');
    expect(page.message).toBe('Le quiz a été soumis à la validation.');
  });

  it('charge le brouillon IA dans l’éditeur sans sauvegarde automatique', () => {
    const question = {
      id: 'generated-question-1',
      type: 'SINGLE_CHOICE',
      title: 'Quelle étape est prioritaire ?',
      description: '',
      required: true,
      points: 1,
      options: [
        { id: 'option-1', label: 'Contrôler la pression', score: 1 },
        { id: 'option-2', label: 'Purger le circuit', score: 0 },
      ],
      matrixRows: [],
      matrixColumns: [],
      correctOptionIds: ['option-1'],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      source: {
        moduleId: 'module-1',
        moduleTitle: 'Module sécurité',
        lessonTitle: null,
        page: 12,
        sourceType: 'page_pdf',
        sourceTitle: 'Page 12',
        excerpt: 'Contrôler la pression avant la purge.',
      },
    };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-120b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      generateQuiz: vi.fn(() =>
        of({
          settings: {
            title: 'Quiz module',
            description: '',
            courseId: 'course-1',
            moduleId: 'module-1',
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
          },
          questions: [question],
        }),
      ),
      createAssessmentQuiz: vi.fn(),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.coursContextuelId = 'course-1';
    page.ouvrirGenerationIA({
      id: 'module-1',
      cours_id: 'course-1',
      titre: 'Module sécurité',
      ordre: 1,
      lecons: [],
    });

    page.genererQuizAvecIA();

    expect(api.generateQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ cours_id: 'course-1', module_id: 'module-1' }),
    );
    expect(page.editeurOuvert).toBe(true);
    expect(page.quizSettings.moduleId).toBe('module-1');
    expect(page.questions[0].source?.page).toBe(12);
    expect(api.createAssessmentQuiz).not.toHaveBeenCalled();
  });
});
