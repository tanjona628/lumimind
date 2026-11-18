import { describe, expect, it } from 'vitest';

import { QuizQuestion } from '../../../services/api/api.services';
import { EvaluationService } from './evaluation.service';

describe('EvaluationService', () => {
  it('grades a fill-in-the-blank response as text instead of requiring a choice', () => {
    const question: QuizQuestion = {
      id: 'fill-in-the-blank',
      type: 'FILL_IN_THE_BLANK',
      type_question: 'REPONSE_COURTE',
      title: 'La monnaie était frappée par un ____.',
      enonce: 'La monnaie était frappée par un ____.',
      description: '',
      propositions: [],
      points: 1,
      options: [],
      correctAnswer: 'trapeziste',
    };
    const service = new EvaluationService();
    service.charger([question]);

    service.repondre(question, 'TRAPÉZISTE');

    expect(service.corriger().questions[0].estCorrect).toBe(true);
    expect(service.resultat?.questions[0].pointsObtenus).toBe(1);
  });
});
