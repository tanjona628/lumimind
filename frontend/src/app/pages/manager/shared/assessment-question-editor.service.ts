import { Injectable } from '@angular/core';

import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
} from '../../../services/api/api.services';

export type AssessmentQuestionContext = 'QUIZ' | 'SURVEY';

@Injectable({ providedIn: 'root' })
export class AssessmentQuestionEditorService {
  createQuestion(
    type: AssessmentQuestionType = 'SINGLE_CHOICE',
    context: AssessmentQuestionContext = 'QUIZ',
  ): AssessmentQuestionDraft {
    const id = `question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const options =
      type === 'TRUE_FALSE' && context === 'QUIZ'
        ? [
            { id: `${id}-true`, label: 'Vrai', score: 1 },
            { id: `${id}-false`, label: 'Faux', score: 0 },
          ]
        : type === 'SINGLE_CHOICE' ||
            type === 'MULTIPLE_CHOICE' ||
            type === 'DROPDOWN' ||
            type === 'RANKING'
          ? [
              { id: `${id}-a`, label: '', ...(context === 'QUIZ' ? { score: 0 } : {}) },
              { id: `${id}-b`, label: '', ...(context === 'QUIZ' ? { score: 0 } : {}) },
            ]
          : [];

    return {
      id,
      type,
      title: '',
      description: '',
      required: context === 'QUIZ',
      points: context === 'QUIZ' ? 1 : 0,
      options,
      matrixRows:
        type === 'MATRIX'
          ? [
              { id: `${id}-row-a`, label: '' },
              { id: `${id}-row-b`, label: '' },
            ]
          : [],
      matrixColumns:
        type === 'MATRIX'
          ? [
              { id: `${id}-column-a`, label: '' },
              { id: `${id}-column-b`, label: '' },
            ]
          : [],
      correctOptionIds: [],
      correctAnswer: '',
      feedbackCorrect: '',
      feedbackIncorrect: '',
      minimum:
        type === 'RATING'
          ? 1
          : type === 'NPS' || (type === 'NUMERIC' && context === 'QUIZ')
            ? 0
            : undefined,
      maximum:
        type === 'RATING'
          ? 5
          : type === 'NPS'
            ? 10
            : type === 'NUMERIC' && context === 'QUIZ'
              ? 100
              : undefined,
      showIfQuestionId: '',
      showIfValue: '',
    };
  }

  changeQuestionType(question: AssessmentQuestionDraft, context: AssessmentQuestionContext): void {
    const replacement = this.createQuestion(question.type, context);
    question.options = replacement.options;
    question.matrixRows = replacement.matrixRows;
    question.matrixColumns = replacement.matrixColumns;
    question.minimum = replacement.minimum;
    question.maximum = replacement.maximum;
    if (context === 'QUIZ') {
      question.correctOptionIds = [];
      question.correctAnswer = '';
    }
  }

  addQuestion(
    questions: AssessmentQuestionDraft[],
    type: AssessmentQuestionType,
    context: AssessmentQuestionContext,
  ): void {
    questions.push(this.createQuestion(type, context));
  }

  removeQuestion(questions: AssessmentQuestionDraft[], index: number): void {
    questions.splice(index, 1);
  }

  moveQuestion(questions: AssessmentQuestionDraft[], index: number, direction: -1 | 1): void {
    this.move(questions, index, direction);
  }

  addOption(question: AssessmentQuestionDraft, context: AssessmentQuestionContext): void {
    question.options.push({
      id: `${question.id}-option-${Date.now()}`,
      label: '',
      ...(context === 'QUIZ' ? { score: 0 } : {}),
    });
  }

  removeOption(question: AssessmentQuestionDraft, index: number): void {
    const [removed] = question.options.splice(index, 1);
    question.correctOptionIds = question.correctOptionIds.filter((id) => id !== removed?.id);
  }

  moveOption(question: AssessmentQuestionDraft, index: number, direction: -1 | 1): void {
    this.move(question.options, index, direction);
  }

  addMatrixElement(question: AssessmentQuestionDraft, axis: 'row' | 'column'): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    items.push({ id: `${question.id}-${axis}-${Date.now()}`, label: '' });
  }

  removeMatrixElement(
    question: AssessmentQuestionDraft,
    axis: 'row' | 'column',
    index: number,
  ): void {
    const items = axis === 'row' ? question.matrixRows : question.matrixColumns;
    const [removed] = items.splice(index, 1);
    if (!removed || !question.correctMatrix) return;
    if (axis === 'row') {
      delete question.correctMatrix[removed.id];
    } else {
      for (const [rowId, columnId] of Object.entries(question.correctMatrix)) {
        if (columnId === removed.id) delete question.correctMatrix[rowId];
      }
    }
  }

  toggleCorrectAnswer(question: AssessmentQuestionDraft, optionId: string): void {
    if (question.correctOptionIds.includes(optionId)) {
      question.correctOptionIds = question.correctOptionIds.filter((id) => id !== optionId);
    } else if (
      question.type === 'SINGLE_CHOICE' ||
      question.type === 'TRUE_FALSE' ||
      question.type === 'DROPDOWN'
    ) {
      question.correctOptionIds = [optionId];
    } else {
      question.correctOptionIds = [...question.correctOptionIds, optionId];
    }
  }

  private move<T>(items: T[], index: number, direction: -1 | 1): void {
    const destination = index + direction;
    if (destination < 0 || destination >= items.length) return;
    [items[index], items[destination]] = [items[destination], items[index]];
  }
}
