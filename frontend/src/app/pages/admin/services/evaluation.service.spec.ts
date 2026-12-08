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

  it('preserves image URLs on visual identification choices', () => {
    const service = new EvaluationService();
    const imageUrl = '/quizzes/options/images/11111111-1111-4111-8111-111111111111';
    const question: QuizQuestion = {
      id: 'visual-identification',
      type: 'VISUAL_IDENTIFICATION',
      type_question: 'VISUAL_IDENTIFICATION',
      title: 'Identifiez le bon équipement.',
      enonce: 'Identifiez le bon équipement.',
      propositions: [],
      points: 1,
      options: [{ id: 'image-1', label: '', imageUrl }],
    };

    expect(service.optionsQuestion(question)[0].imageUrl).toBe(imageUrl);
  });

  it('collects and corrects each field in a form response', () => {
    const service = new EvaluationService();
    const question: QuizQuestion = {
      id: 'form-question',
      type: 'FORM',
      type_question: 'FORM',
      title: 'Renseignez le formulaire.',
      enonce: 'Renseignez le formulaire.',
      propositions: [],
      points: 2,
      options: [],
      formFields: [
        { id: 'name', label: 'Nom', type: 'TEXT', correctAnswer: 'Pompe A' },
        { id: 'pressure', label: 'Pression', type: 'NUMBER', correctAnswer: '2.5' },
      ],
    };
    service.charger([question]);

    service.repondreChampFormulaire(question, 'name', 'Pompe A');
    service.repondreChampFormulaire(question, 'pressure', '2.50');

    expect(service.exporterReponses()['form-question']).toEqual({
      name: 'Pompe A',
      pressure: '2.50',
    });
    expect(service.corriger().questions[0].estCorrect).toBe(true);

    service.repondreChampFormulaire(question, 'name', 'pompe a');
    expect(service.corriger().questions[0].estCorrect).toBe(false);
    expect(service.resultat?.questions[0].pointsObtenus).toBe(1);

    service.repondreChampFormulaire(question, 'name', 'Pompe A');
    service.repondreChampFormulaire(question, 'pressure', '3');
    expect(service.corriger().questions[0].estCorrect).toBe(false);
    expect(service.resultat?.questions[0].pointsObtenus).toBe(1);
  });
});
