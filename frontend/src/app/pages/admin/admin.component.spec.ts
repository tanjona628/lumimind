import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiService, Quiz } from '../../services/api/api.services';
import { AdminComponent } from './admin.component';

describe('AdminComponent', () => {
  let component: AdminComponent;
  let fixture: ComponentFixture<AdminComponent>;

  const quiz: Quiz = {
    id: 'quiz-1',
    titre: 'Exemple de validation',
    description: 'Quiz de démonstration',
    statut: 'SOUMIS_N1',
    cree_par: 'test',
    cree_le: '2026-01-01T00:00:00Z',
    niveau: 'INTERMEDIAIRE',
    langue: 'fr',
    questions: [
      {
        id: 'q1',
        type: 'SINGLE_CHOICE',
        title: 'La bonne réponse est A',
        enonce: 'La bonne réponse est A',
        type_question: 'QCM',
        propositions: ['A', 'B'],
        points: 2,
        options: [
          { id: 'a', label: 'A', score: 1 },
          { id: 'b', label: 'B', score: 0 },
        ],
        correctOptionIds: ['a'],
      },
      {
        id: 'q2',
        type: 'MULTIPLE_CHOICE',
        title: 'Réponses correctes : A et C',
        enonce: 'Réponses correctes : A et C',
        type_question: 'QCM',
        propositions: ['A', 'B', 'C'],
        points: 3,
        options: [
          { id: 'a', label: 'A', score: 1 },
          { id: 'b', label: 'B', score: 0 },
          { id: 'c', label: 'C', score: 1 },
        ],
        correctOptionIds: ['a', 'c'],
      },
      {
        id: 'q3',
        type: 'TRUE_FALSE',
        title: 'La Terre est ronde',
        enonce: 'La Terre est ronde',
        type_question: 'VRAI_FAUX',
        propositions: ['Vrai', 'Faux'],
        points: 2,
        options: [
          { id: 'true', label: 'Vrai', score: 1 },
          { id: 'false', label: 'Faux', score: 0 },
        ],
        correctOptionIds: ['true'],
      },
    ],
    settings: {},
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        {
          provide: ApiService,
          useValue: {
            getCourses: () => of([]),
            getQuizzes: () => of([quiz]),
            getSurveys: () => of([]),
            validateCourse: () => of(undefined),
            validateQuiz: () => of(undefined),
            validateSurvey: () => of(undefined),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('calculates the quiz score and shows the selected and correct answers', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.selectionnerOption(quiz.questions[0], 'a');
    component.selectionnerOption(quiz.questions[1], 'a');
    component.selectionnerOption(quiz.questions[1], 'c');
    component.selectionnerOption(quiz.questions[2], 'false');

    component.corrigerQuiz();
    const resultat = component.resultatQuiz;

    expect(resultat?.noteObtenue).toBe(5);
    expect(resultat?.noteMaximale).toBe(7);
    expect(resultat?.pourcentage).toBe(71);
    expect(resultat?.questions[0].reponseCorrecte).toEqual(['a']);
    expect(resultat?.questions[0].reponsesUtilisateur).toEqual(['a']);
    expect(resultat?.questions[1].pointsObtenus).toBe(3);
    expect(resultat?.questions[2].reponseCorrecte).toEqual(['true']);
    expect(resultat?.questions[0].estCorrect).toBe(true);
  });

  it('shows one correction question at a time and advances with pass', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.corrigerQuiz();
    expect(component.indexQuestionCorrection).toBe(0);

    component.passerQuestionCorrection();
    expect(component.indexQuestionCorrection).toBe(1);

    component.passerQuestionCorrection();
    component.passerQuestionCorrection();
    expect(component.resultatQuiz?.questions.length).toBe(3);
  });

  it('returns all answers and the exact result for an incorrect selection', () => {
    component.ouvrirApercuQuiz({
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      description: quiz.description ?? '',
      statut: quiz.statut,
      creeLe: quiz.cree_le,
      quiz,
    });

    component.selectionnerOption(quiz.questions[0], 'b');
    component.selectionnerOption(quiz.questions[1], 'a');
    component.selectionnerOption(quiz.questions[2], 'false');

    component.corrigerQuiz();
    const resultat = component.resultatQuiz;

    expect(resultat?.noteObtenue).toBe(0);
    expect(resultat?.questions[0].estCorrect).toBe(false);
    expect(resultat?.questions[1].pointsObtenus).toBe(0);
    expect(resultat?.questions[2].estCorrect).toBe(false);
  });
});