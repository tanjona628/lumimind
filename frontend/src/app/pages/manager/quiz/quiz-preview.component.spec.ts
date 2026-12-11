import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { EvaluationService } from '../../admin/services/evaluation.service';
import { Quiz } from '../../../services/api/api.services';
import { QuizPreviewComponent } from './quiz-preview.component';

describe('QuizPreviewComponent', () => {
  const createComponent = () =>
    new QuizPreviewComponent(
      new EvaluationService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

  it('randomizes the question order for learners without changing manager previews', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const questions = Array.from({ length: 3 }, (_, index) => ({
      id: `question-${index + 1}`,
      title: `Question ${index + 1}`,
      enonce: `Question ${index + 1}`,
      type: 'SHORT_TEXT' as const,
      type_question: 'SHORT_TEXT',
      propositions: [],
      points: 1,
    }));
    const quiz: Quiz = {
      id: 'quiz-random-order',
      titre: 'Ordre aléatoire',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions,
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };

    try {
      const learner = createComponent();
      learner.quiz = quiz;
      learner.modeApprenant = true;
      learner.ngOnChanges({
        quiz: new SimpleChange(null, quiz, true),
        modeApprenant: new SimpleChange(false, true, true),
      });

      expect(learner.questionsEvaluation.map((question) => question.id)).toEqual([
        'question-2',
        'question-3',
        'question-1',
      ]);

      const manager = createComponent();
      manager.quiz = quiz;
      manager.ngOnChanges({ quiz: new SimpleChange(null, quiz, true) });
      expect(manager.questionsEvaluation.map((question) => question.id)).toEqual([
        'question-1',
        'question-2',
        'question-3',
      ]);
    } finally {
      random.mockRestore();
    }
  });

  it('uses French labels for question types', () => {
    const component = createComponent();

    expect(component.libelleTypeQuestion('FORM')).toBe('Formulaire');
    expect(component.libelleTypeQuestion('VISUAL_IDENTIFICATION')).toBe(
      'Identification visuelle',
    );
    expect(component.libelleTypeQuestion('UNKNOWN_TYPE')).toBe('Question');
  });

  it('expands the learner view only while a form question is active', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const component = createComponent();
    const formulaire = {
      id: 'question-form',
      title: 'Identifier le document',
      enonce: 'Identifier le document',
      type: 'FORM' as const,
      type_question: 'FORM',
      propositions: [],
      points: 1,
      imageUrl: '/image.png',
      formFields: [{ id: 'field-1', label: 'Type', type: 'TEXT' as const }],
    };
    const quiz: Quiz = {
      id: 'quiz-form',
      titre: 'Question formulaire',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [
        formulaire,
        {
          id: 'question-text',
          title: 'Question texte',
          enonce: 'Question texte',
          type: 'SHORT_TEXT',
          type_question: 'SHORT_TEXT',
          propositions: [],
          points: 1,
        },
      ],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };
    const etatsFormulaire: boolean[] = [];
    component.formulaireActifChange.subscribe((actif) => etatsFormulaire.push(actif));
    component.quiz = quiz;
    component.modeApprenant = true;

    try {
      component.ngOnChanges({
        quiz: new SimpleChange(null, quiz, true),
        modeApprenant: new SimpleChange(false, true, true),
      });

      expect(component.formulaireActif).toBe(true);
      expect(etatsFormulaire[etatsFormulaire.length - 1]).toBe(true);

      component.naviguerQuestion(1);

      expect(component.formulaireActif).toBe(false);
      expect(etatsFormulaire[etatsFormulaire.length - 1]).toBe(false);
    } finally {
      random.mockRestore();
    }
  });

  it('runs the learner simulation and exposes submitted answers', () => {
    const quiz: Quiz = {
      id: 'quiz-preview',
      titre: 'Quiz aperçu',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [
        {
          id: 'question-1',
          title: 'Question 1',
          enonce: 'Question 1',
          type: 'SINGLE_CHOICE',
          type_question: 'SINGLE_CHOICE',
          propositions: [],
          points: 1,
          options: [
            { id: 'option-a', label: 'Option A', score: 0 },
            { id: 'option-b', label: 'Option B', score: 0 },
          ],
          correctOptionIds: ['option-a'],
        },
        {
          id: 'question-2',
          title: 'Question 2',
          enonce: 'Question 2',
          type_question: 'SHORT_TEXT',
          propositions: [],
          points: 1,
        },
      ],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };
    const component = createComponent();
    component.quiz = quiz;
    component.ngOnChanges({ quiz: new SimpleChange(null, quiz, true) });

    expect(component.questionActive?.id).toBe('question-1');

    component.selectionnerOption(quiz.questions[0], 'option-a');
    expect(component.optionSelectionnee(quiz.questions[0], 'option-a')).toBe(true);

    component.naviguerQuestion(1);
    expect(component.questionActive?.id).toBe('question-2');

    component.selectionnerOption(quiz.questions[0], 'option-b');
    component.reponsesSoumises = { 'question-1': 'option-b' };
    expect(component.reponseSoumise(quiz.questions[0])).toBe('Option B');
  });

  it('shows each submitted form answer beside its expected answer', async () => {
    await TestBed.configureTestingModule({
      imports: [QuizPreviewComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(QuizPreviewComponent);
    const component = fixture.componentInstance;
    const quiz: Quiz = {
      id: 'quiz-form-result',
      titre: 'Correction formulaire',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [
        {
          id: 'question-form',
          title: 'Complétez les champs',
          enonce: 'Complétez les champs',
          type: 'FORM',
          type_question: 'FORM',
          propositions: [],
          points: 4,
          formFields: [
            { id: 'field-title', label: 'Titre', type: 'TEXT', correctAnswer: 'Fondements du Lean' },
            { id: 'field-principles', label: 'Principes', type: 'TEXT', correctAnswer: 'Se connecter' },
          ],
        },
      ],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-12-10T00:00:00Z',
    };
    component.quiz = quiz;
    component.modeApprenant = true;
    component.tentativeSoumise = true;
    component.reponsesSoumises = {
      'question-form': {
        'field-title': 'Fondements du Lean',
        'field-principles': 'Se concentrer',
      },
    };
    component.resultatsSoumis = [
      {
        id: 'question-form',
        reussie: false,
        feedback: 'Certaines réponses du formulaire sont incorrectes. Les bonnes réponses sont agrégées.',
        points_obtenus: 2,
        points_possibles: 4,
        champs_formulaire: [
          {
            id: 'field-title',
            label: 'Titre',
            reussie: true,
            points_obtenus: 2,
            points_possibles: 2,
            reponse: 'Fondements du Lean',
            reponse_correcte: 'Fondements du Lean',
          },
          {
            id: 'field-principles',
            label: 'Principes',
            reussie: false,
            points_obtenus: 0,
            points_possibles: 2,
            reponse: 'Se concentrer',
            reponse_correcte: 'Se connecter',
          },
        ],
      },
    ];
    component.ngOnChanges({
      quiz: new SimpleChange(null, quiz, true),
      modeApprenant: new SimpleChange(false, true, true),
      tentativeSoumise: new SimpleChange(false, true, true),
    });
    fixture.detectChanges();

    const content = fixture.nativeElement.textContent as string;
    expect(content).toContain('Titre');
    expect(content).toContain('Se concentrer');
    expect(content).toContain('Se connecter');
    expect(content).not.toContain('Les bonnes réponses sont agrégées.');

    fixture.destroy();
    TestBed.resetTestingModule();
  });

  it('grays and locks the QCM once the learner attempt is submitted', () => {
    const component = createComponent();
    component.modeApprenant = true;
    component.quiz = {
      id: 'quiz-submitted',
      titre: 'Quiz soumis',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [
        {
          id: 'question-1',
          title: 'Question 1',
          enonce: 'Question 1',
          type: 'SINGLE_CHOICE',
          type_question: 'SINGLE_CHOICE',
          propositions: [],
          points: 1,
          options: [{ id: 'option-a', label: 'Option A', score: 1 }],
          correctOptionIds: ['option-a'],
        },
      ],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };
    component.ngOnChanges({
      quiz: new SimpleChange(null, component.quiz, true),
      modeApprenant: new SimpleChange(false, true, true),
    });

    component.selectionnerOption(component.questionActive!, 'option-a');
    component.tentativeSoumise = true;
    component.ngOnChanges({
      tentativeSoumise: new SimpleChange(false, true, true),
    });

    expect(component.peutSoumettre).toBe(false);
    component.selectionnerOption(component.questionActive!, 'option-a');
    component.repondre(component.questionActive!, 'Nouvelle valeur');
    expect(component.optionSelectionnee(component.questionActive!, 'option-a')).toBe(true);
  });

  it('passes a question without keeping its answer and enables submission only on the last question', () => {
    const component = createComponent();
    const quiz: Quiz = {
      id: 'quiz-skip',
      titre: 'Quiz avec question passée',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [
        {
          id: 'question-1',
          title: 'Question 1',
          enonce: 'Question 1',
          type: 'SINGLE_CHOICE',
          type_question: 'SINGLE_CHOICE',
          propositions: [],
          points: 1,
          options: [{ id: 'option-a', label: 'Option A', score: 0 }],
          correctOptionIds: ['option-a'],
        },
        {
          id: 'question-2',
          title: 'Question 2',
          enonce: 'Question 2',
          type: 'MULTIPLE_CHOICE',
          type_question: 'MULTIPLE_CHOICE',
          propositions: [],
          points: 1,
          options: [
            { id: 'option-b', label: 'Option B', score: 0 },
            { id: 'option-c', label: 'Option C', score: 0 },
          ],
          correctOptionIds: ['option-b', 'option-c'],
        },
      ],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };
    component.quiz = quiz;
    component.modeApprenant = true;
    component.ngOnChanges({
      quiz: new SimpleChange(null, quiz, true),
      modeApprenant: new SimpleChange(false, true, true),
    });

    expect(component.peutSoumettre).toBe(false);
    const skippedQuestion = component.questionActive;
    expect(skippedQuestion).not.toBeNull();
    if (!skippedQuestion) return;
    component.selectionnerOption(skippedQuestion, 'option-a');
    component.passerQuestion();

    expect(component.positionQuestionActive).toBe(1);
    expect(component.peutSoumettre).toBe(true);
    expect(component.exporterSoumission()).toEqual({
      answers: {},
      skippedQuestionIds: [skippedQuestion.id],
    });

    const answeredQuestion = component.questionActive;
    expect(answeredQuestion).not.toBeNull();
    if (!answeredQuestion) return;
    component.repondre(answeredQuestion, 'answer');
    const expectedAnswers: Record<string, string> = {};
    expectedAnswers[String(answeredQuestion.id)] = 'answer';
    expect(component.exporterSoumission()).toEqual({
      answers: expectedAnswers,
      skippedQuestionIds: [skippedQuestion.id],
    });
  });

  it('exposes the configured per-question feedback after the learner submits', () => {
    const component = createComponent();
    const question = {
      id: 'question-1',
      title: 'Question 1',
      type: 'SINGLE_CHOICE' as const,
      type_question: 'SINGLE_CHOICE',
      enonce: 'Question 1',
      propositions: ['Option A'],
      points: 1,
      options: [{ id: 'option-a', label: 'Option A', score: 1 }],
      correctOptionIds: ['option-a'],
    };
    const quiz: Quiz = {
      id: 'quiz-feedback',
      titre: 'Quiz feedback',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [question],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
    };
    component.quiz = quiz;
    component.ngOnChanges({ quiz: new SimpleChange(null, quiz, true) });
    component.resultatsSoumis = [
      { id: question.id, reussie: false, feedback: 'Relisez la consigne.' },
    ];

    expect(component.resultatSoumise(quiz.questions[0])).toEqual({
      id: question.id,
      reussie: false,
      feedback: 'Relisez la consigne.',
    });
  });

  it('submits the current responses immediately when the server session has expired', () => {
    const changeDetectorRef = { markForCheck: vi.fn() };
    const component = new QuizPreviewComponent(
      new EvaluationService(),
      changeDetectorRef as unknown as ChangeDetectorRef,
    );
    const quiz: Quiz = {
      id: 'quiz-timed',
      titre: 'Quiz chronométré',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-11-19T00:00:00Z',
      duree_minutes: 1,
    };
    const emettreSoumission = vi.spyOn(component.soumettre, 'emit');
    component.quiz = quiz;
    component.modeApprenant = true;
    component.sessionDemarreeLe = new Date(Date.now() - 60_000).toISOString();
    component.sessionDureeMinutes = 1;
    component.ngOnChanges({
      quiz: new SimpleChange(null, quiz, true),
      modeApprenant: new SimpleChange(false, true, true),
      sessionDemarreeLe: new SimpleChange(null, component.sessionDemarreeLe, true),
      sessionDureeMinutes: new SimpleChange(null, 1, true),
    });

    expect(emettreSoumission).toHaveBeenCalledOnce();
    expect(changeDetectorRef.markForCheck).toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('updates the displayed countdown every second without requiring a question interaction', async () => {
    vi.useFakeTimers();
    try {
      const changeDetectorRef = { markForCheck: vi.fn() };
      const component = new QuizPreviewComponent(
        new EvaluationService(),
        changeDetectorRef as unknown as ChangeDetectorRef,
      );
      const quiz = {
        id: 'quiz-running',
        titre: 'Quiz en cours',
        description: '',
        cours_id: 'course-1',
        module_id: null,
        questions: [],
        niveau: 'INTERMEDIAIRE',
        langue: 'fr',
        statut: 'PUBLIE',
        cree_par: 'manager-1',
        cree_le: '2026-11-19T00:00:00Z',
      } as Quiz;
      component.quiz = quiz;
      component.modeApprenant = true;
      component.sessionDemarreeLe = new Date(Date.now()).toISOString();
      component.sessionDureeMinutes = 1;
      component.ngOnChanges({
        quiz: new SimpleChange(null, quiz, true),
        modeApprenant: new SimpleChange(false, true, true),
        sessionDemarreeLe: new SimpleChange(null, component.sessionDemarreeLe, true),
        sessionDureeMinutes: new SimpleChange(null, 1, true),
      });

      expect(component.tempsRestant).toBe('01:00');
      await vi.advanceTimersByTimeAsync(1000);
      expect(component.tempsRestant).toBe('00:59');
      expect(changeDetectorRef.markForCheck).toHaveBeenCalledTimes(2);
      component.ngOnDestroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
