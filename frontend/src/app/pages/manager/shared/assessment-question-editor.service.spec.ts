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
    expect(surveyQuestion.options.every((option) => option.score === undefined)).toBe(true);
    expect(surveyQuestion.required).toBe(false);
    expect(surveyQuestion.points).toBe(0);
  });

  it('removes a deleted option from the quiz correct-answer selection', () => {
    const question = editor.createQuestion('MULTIPLE_CHOICE', 'QUIZ');
    question.correctOptionIds = [question.options[0].id, question.options[1].id];

    editor.removeOption(question, 0);

    expect(question.correctOptionIds).toEqual([question.options[0].id]);
  });
});
