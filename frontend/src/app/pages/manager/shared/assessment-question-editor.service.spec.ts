import { beforeEach, describe, expect, it } from 'vitest';

import { AssessmentQuestionEditorService } from './assessment-question-editor.service';

describe('AssessmentQuestionEditorService', () => {
  let editor: AssessmentQuestionEditorService;

  beforeEach(() => {
    editor = new AssessmentQuestionEditorService();
  });

  it('creates quiz and survey questions with their respective defaults', () => {
    const quizQuestion = editor.createQuestion('TRUE_FALSE', 'QUIZ');
    const surveyQuestion = editor.createQuestion('SINGLE_CHOICE', 'SURVEY');

    expect(quizQuestion.options.map((option) => option.label)).toEqual(['Vrai', 'Faux']);
    expect(quizQuestion.required).toBe(true);
    expect(quizQuestion.points).toBe(1);
    expect(quizQuestion.feedbackCorrect).toContain('correcte');
    expect(quizQuestion.feedbackIncorrect).toContain('incorrecte');
    expect(surveyQuestion.options.every((option) => option.score === undefined)).toBe(true);
    expect(surveyQuestion.required).toBe(false);
    expect(surveyQuestion.points).toBe(0);
    expect(surveyQuestion.feedbackCorrect).toBe('');
    expect(surveyQuestion.feedbackIncorrect).toBe('');
  });

  it('adapte les retours par défaut au type et préserve les retours personnalisés', () => {
    const question = editor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    question.type = 'MULTIPLE_CHOICE';

    editor.changeQuestionType(question, 'QUIZ');

    expect(question.feedbackCorrect).toBe('Les réponses sélectionnées sont correctes.');
    expect(question.feedbackIncorrect).toBe('Certaines réponses sont incorrectes ou manquantes.');

    question.feedbackCorrect = 'Bravo, détail personnalisé.';
    question.type = 'NUMERIC';
    editor.changeQuestionType(question, 'QUIZ');

    expect(question.feedbackCorrect).toBe('Bravo, détail personnalisé.');
    expect(question.feedbackIncorrect).toBe('La valeur numérique saisie est incorrecte. Vérifiez votre calcul.');
  });

  it('removes a deleted option from the quiz correct-answer selection', () => {
    const question = editor.createQuestion('MULTIPLE_CHOICE', 'QUIZ');
    question.correctOptionIds = [question.options[0].id, question.options[1].id];

    editor.removeOption(question, 0);

    expect(question.correctOptionIds).toEqual([question.options[0].id]);
  });

  it('creates visual identification choices and allows selecting only one correct image', () => {
    const question = editor.createQuestion('VISUAL_IDENTIFICATION', 'QUIZ');
    expect(question.options).toHaveLength(1);

    editor.addOption(question, 'QUIZ');
    expect(question.options).toHaveLength(2);

    editor.toggleCorrectAnswer(question, question.options[0].id);
    editor.toggleCorrectAnswer(question, question.options[1].id);

    expect(question.correctOptionIds).toEqual([question.options[1].id]);
    expect(question.feedbackIncorrect).toContain('image');
  });

  it('creates form questions with no predefined fields and form-specific feedback', () => {
    const question = editor.createQuestion('FORM', 'QUIZ');

    expect(question.formFields).toEqual([]);
    expect(question.imageUrl).toBeNull();
    expect(question.feedbackCorrect).toContain('formulaire');
    expect(question.feedbackIncorrect).toContain('formulaire');
  });

  it('adds one or multiple correct options to the incorrect-answer feedback', () => {
    const question = editor.createQuestion('SINGLE_CHOICE', 'QUIZ');
    question.feedbackIncorrect = 'Réponse incorrecte.';
    question.options[0].label = 'Réduire le gaspillage';
    question.options[1].label = 'Réduire les effectifs';
    question.correctOptionIds = [question.options[0].id];

    expect(editor.retourIncorrectAvecBonneReponse(question)).toBe(
      'Réponse incorrecte. La bonne réponse est « Réduire le gaspillage ».',
    );

    question.type = 'MULTIPLE_CHOICE';
    question.correctOptionIds = question.options.map((option) => option.id);
    expect(editor.retourIncorrectAvecBonneReponse(question)).toBe(
      'Réponse incorrecte. Les bonnes réponses sont : « Réduire le gaspillage », « Réduire les effectifs ».',
    );
  });

  it('includes the expected response for text and matrix questions', () => {
    const textQuestion = editor.createQuestion('SHORT_TEXT', 'QUIZ');
    textQuestion.correctAnswer = 'Paris';
    expect(editor.retourIncorrectAvecBonneReponse(textQuestion)).toContain(
      'La bonne réponse est « Paris ».',
    );

    const matrixQuestion = editor.createQuestion('MATRIX', 'QUIZ');
    matrixQuestion.matrixRows[0].label = 'Équipe';
    matrixQuestion.matrixColumns[0].label = 'Réponse A';
    matrixQuestion.correctMatrix = {
      [matrixQuestion.matrixRows[0].id]: matrixQuestion.matrixColumns[0].id,
    };
    expect(editor.retourIncorrectAvecBonneReponse(matrixQuestion)).toContain(
      `La bonne réponse est « Équipe → Réponse A ».`,
    );
  });
});
