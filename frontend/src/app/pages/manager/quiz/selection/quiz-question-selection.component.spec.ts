import '@angular/compiler';
import { ElementRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import {
  AssessmentQuestionDraft,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { QuizQuestionSelectionComponent } from './quiz-question-selection.component';

function question(id: string): AssessmentQuestionDraft {
  return {
    id,
    type: 'SHORT_TEXT',
    title: `Question ${id}`,
    description: '',
    required: true,
    points: 1,
    options: [],
    imageUrl: null,
    formFields: [],
    matrixRows: [],
    matrixColumns: [],
    correctMatrix: {},
    correctOptionIds: [],
    correctAnswer: 'Réponse',
    feedbackCorrect: '',
    feedbackIncorrect: '',
    showIfQuestionId: '',
    showIfValue: '',
    source: null,
  };
}

describe('QuizQuestionSelectionComponent', () => {
  it('focuses and selects the title input when opening title editing', () => {
    const component = new QuizQuestionSelectionComponent();
    const focus = vi.fn();
    const select = vi.fn();
    const titleInput = { focus, select } as unknown as HTMLInputElement;
    const emittedValues: boolean[] = [];
    component.editionTitreChange.subscribe((value) => emittedValues.push(value));

    component.basculerEditionTitre();
    component.titreQuizInput = new ElementRef(titleInput);

    expect(emittedValues).toEqual([true]);
    expect(focus).toHaveBeenCalledOnce();
    expect(select).toHaveBeenCalledOnce();
  });

  it('calcule la sélection partielle et le barème affiché', () => {
    const component = new QuizQuestionSelectionComponent();
    const firstEntry = { key: 'first', question: question('first') };
    const secondEntry = { key: 'second', question: question('second') };
    component.entreesDisponibles = [firstEntry, secondEntry];
    component.questionsSelectionnees = new Map([['first', question('copy-first')]]);
    component.quizSettings = {
      title: 'QCM',
      description: '',
      courseId: 'course-1',
      moduleId: '',
      language: 'fr',
      difficulty: 'INTERMEDIAIRE',
      durationMinutes: null,
      attemptsAllowed: 1,
      passingScore: 5,
      passingGrade: 50,
      gradingMethod: 'HIGHEST',
      shuffleQuestions: false,
      shuffleAnswers: false,
      oneQuestionPerPage: false,
      showFeedback: true,
      availableFrom: '',
      availableUntil: '',
      scoreMode: 'RANDOM',
      maxScore: 10,
      questionPoints: {},
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    } satisfies QuizEditorSettings;
    component.questions = [
      { ...question('copy-first'), points: 6 },
      { ...question('copy-second'), points: 4 },
    ];

    expect(component.selectionPartielle).toBe(true);
    expect(component.totalPoints()).toBe(10);
    component.quizSettings.questionPoints = { 'copy-first': 3, 'copy-second': 7 };
    expect(component.totalPoints()).toBe(10);
    expect(component.maxPoints(component.questions[0])).toBe(3);
    expect(component.libelleReponse(component.questions[0])).toBe('Réponse');
  });
});
