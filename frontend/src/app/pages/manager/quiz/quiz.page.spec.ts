import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange } from '@angular/core';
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
        of({ provider: 'Groq', model: 'openai/gpt-oss-20b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
    };
    component = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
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

  it('soumet un brouillon à la validation et actualise son statut', () => {
    const submittedQuiz = { ...quiz, statut: 'SOUMIS_N1' as const };
    const api = {
      getCourses: vi.fn(() => of([])),
      getProcessus: vi.fn(() => of([])),
      getQuizGenerationConfig: vi.fn(() =>
        of({ provider: 'Groq', model: 'openai/gpt-oss-20b' }),
      ),
      getQuizzes: vi.fn(() => of([quiz])),
      submitQuizForValidation: vi.fn(() => of(submittedQuiz)),
    };
    const page = new QuizPage(
      new QuizFacade(api as unknown as ApiService),
      new AssessmentQuestionEditorService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

    page.soumettreQuizPourValidation(quiz);

    expect(api.submitQuizForValidation).toHaveBeenCalledWith(quiz.id);
    expect(page.quizs[0].statut).toBe('SOUMIS_N1');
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
        of({ provider: 'Groq', model: 'openai/gpt-oss-20b' }),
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
