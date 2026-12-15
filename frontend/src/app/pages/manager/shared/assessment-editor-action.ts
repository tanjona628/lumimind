import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
} from '../../../services/api/api.services';

export type AssessmentEditorAction =
  | { type: 'close' }
  | { type: 'example' }
  | { type: 'save' }
  | { type: 'export' }
  | { type: 'add-question'; questionType: AssessmentQuestionType }
  | { type: 'delete-question'; index: number }
  | { type: 'move-question'; index: number; direction: -1 | 1 }
  | { type: 'change-question-type'; question: AssessmentQuestionDraft }
  | { type: 'add-option'; question: AssessmentQuestionDraft }
  | { type: 'delete-option'; question: AssessmentQuestionDraft; index: number }
  | { type: 'move-option'; question: AssessmentQuestionDraft; index: number; direction: -1 | 1 }
  | {
      type: 'add-matrix-element';
      question: AssessmentQuestionDraft;
      axis: 'row' | 'column';
    }
  | {
      type: 'delete-matrix-element';
      question: AssessmentQuestionDraft;
      axis: 'row' | 'column';
      index: number;
    }
  | {
      type: 'delete-form-field';
      question: AssessmentQuestionDraft;
      fieldId: string;
    };
