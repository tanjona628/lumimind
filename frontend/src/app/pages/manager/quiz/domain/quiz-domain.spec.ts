import { describe, expect, it } from 'vitest';
import { AssessmentQuestionDraft } from '../../../../services/api/api.services';
import {
  copierQuestionAvecIdentifiant,
  reconstruireQuestionsSelectionnees,
} from './quiz-question-copy';
import { estNomQuizDuCours, nomQuizDuCours, titreQuizParDefautDuCours } from './quiz-naming';
import { validerContenuQuestions } from './quiz-question-validation';
import {
  calculerRepartitionAleatoire,
  pointsAttribuesQuestion,
  repartitionAleatoireValide,
  totalPointsAttribues,
} from './quiz-scoring';

function question(overrides: Partial<AssessmentQuestionDraft> = {}): AssessmentQuestionDraft {
  return {
    id: 'question-1',
    type: 'SINGLE_CHOICE',
    title: 'Question',
    description: '',
    required: true,
    points: 1,
    options: [
      { id: 'option-1', label: 'Option 1' },
      { id: 'option-2', label: 'Option 2' },
    ],
    imageUrl: null,
    formFields: [],
    matrixRows: [],
    matrixColumns: [],
    correctMatrix: {},
    correctOptionIds: ['option-1'],
    correctAnswer: '',
    feedbackCorrect: '',
    feedbackIncorrect: '',
    showIfQuestionId: '',
    showIfValue: '',
    source: null,
    ...overrides,
  };
}

describe('quiz domain helpers', () => {
  it('conserve les formats de nom de cours et génère le prochain titre de QCM', () => {
    expect(nomQuizDuCours('Développement - Formation')).toBe('QCM_Développement_Formation');
    expect(estNomQuizDuCours('quiz-developpement_formation', 'Développement - Formation')).toBe(true);
    expect(
      titreQuizParDefautDuCours('Développement - Formation', [
        { titre: 'qcm-developpement-formation-1' },
        { titre: 'quiz-developpement-formation-3' },
      ]),
    ).toBe('QCM_Développement_Formation_4');
    expect(
      titreQuizParDefautDuCours('Cours SCIENCES', [{ titre: 'QCM_Cours_SCIENCES_2' }]),
    ).toBe('QCM_Cours_SCIENCES_3');
  });

  it('copie une question avec des références remappées et des champs indépendants', () => {
    const source = question({
      type: 'MATRIX',
      options: [{ id: 'option-1', label: 'Option' }],
      correctOptionIds: ['option-1'],
      formFields: [{ id: 'field-1', label: 'Champ', type: 'TEXT', correctAnswer: 'Réponse' }],
      matrixRows: [{ id: 'row-1', label: 'Ligne' }],
      matrixColumns: [{ id: 'column-1', label: 'Colonne' }],
      correctMatrix: { 'row-1': 'column-1' },
    });

    const copy = copierQuestionAvecIdentifiant(source, 'copied-question');

    expect(copy).toMatchObject({
      id: 'copied-question',
      correctOptionIds: ['copied-question-option-1'],
      correctMatrix: { 'copied-question-row-1': 'copied-question-column-1' },
    });
    expect(copy.formFields).toEqual(source.formFields);
    expect(copy.formFields).not.toBe(source.formFields);
    expect(copy.formFields[0]).not.toBe(source.formFields[0]);
  });

  it('reconstruit les questions sélectionnées dans l’ordre et remappe les conditions', () => {
    const first = question({ id: 'copy-1' });
    const second = question({
      id: 'copy-2',
      showIfQuestionId: 'source-1',
      showIfValue: 'Option 1',
    });
    const available = [
      { key: 'first', question: question({ id: 'source-1' }) },
      {
        key: 'second',
        question: question({ id: 'source-2', showIfQuestionId: 'source-1' }),
      },
    ];

    const result = reconstruireQuestionsSelectionnees(
      available,
      new Map([
        ['second', second],
        ['first', first],
      ]),
    );

    expect(result.map((item) => item.id)).toEqual(['copy-1', 'copy-2']);
    expect(result[1].showIfQuestionId).toBe('copy-1');
  });

  it('valide les images et les références des questions conditionnelles', () => {
    const visualQuestion = question({
      type: 'VISUAL_IDENTIFICATION',
      options: [
        { id: 'image-1', label: '', imageUrl: 'image-1.png' },
        { id: 'image-2', label: '', imageUrl: 'image-2.png' },
      ],
      correctOptionIds: ['image-1'],
    });
    const missingImage = question({
      ...visualQuestion,
      id: 'invalid-visual',
      options: [
        { id: 'image-1', label: '', imageUrl: '' },
        { id: 'image-2', label: '', imageUrl: 'image-2.png' },
      ],
    });

    expect(validerContenuQuestions([visualQuestion])).toBeNull();
    expect(validerContenuQuestions([missingImage])).toContain('choix doivent être complets');

    const conditionalQuestion = question({
      id: 'question-2',
      showIfQuestionId: 'missing-question',
      showIfValue: 'Option',
    });
    expect(validerContenuQuestions([question(), conditionalQuestion])).toContain(
      'question précédente',
    );
  });

  it('répartit les points au centième et valide les totaux et écarts', () => {
    const questions = [
      question({ id: 'question-1', points: 1 }),
      question({ id: 'question-2', points: 1 }),
      question({ id: 'question-3', points: 1 }),
    ];
    const points = calculerRepartitionAleatoire(questions, 10, () => 0)!;

    expect(Object.values(points).reduce((total, valeur) => total + valeur, 0)).toBeCloseTo(10, 2);
    expect(Math.max(...Object.values(points)) - Math.min(...Object.values(points))).toBeLessThanOrEqual(
      0.01,
    );
    expect(repartitionAleatoireValide(questions, points, 10)).toBe(true);
    expect(repartitionAleatoireValide(questions, { ...points, 'question-1': 3.35 }, 10)).toBe(false);
    expect(calculerRepartitionAleatoire(questions, 0)).toBeNull();
  });

  it('calcule les points attribués selon le mode et additionne le barème', () => {
    const questions = [
      question({ id: 'question-1', points: 2 }),
      question({ id: 'question-2', points: 3 }),
    ];
    const pointsParQuestion = { 'question-1': 4 };

    expect(pointsAttribuesQuestion(questions[0], pointsParQuestion, true)).toBe(4);
    expect(pointsAttribuesQuestion(questions[0], pointsParQuestion, false)).toBe(2);
    expect(totalPointsAttribues(questions, pointsParQuestion, true)).toBe(7);
    expect(totalPointsAttribues(questions, pointsParQuestion, false)).toBe(5);
  });
});
