import type { AssessmentQuestionDraft, AssessmentQuestionType, QuizEditorSettings } from '../../../../services/api/api.services';

export interface RetourSelectionApresCreation {
  quizId: string | null;
  settings: QuizEditorSettings;
  editionTitre: boolean;
  creationQuizCoursOuverte: boolean;
  quizCreationModuleId: string | null;
  questionsSelectionnees: Map<string, AssessmentQuestionDraft>;
  questionNouvelle: AssessmentQuestionDraft | null;
}

export const TYPES_QUESTION_SUPPORTES: AssessmentQuestionType[] = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'VISUAL_IDENTIFICATION',
  'FORM',
  'TRUE_FALSE',
  'FILL_IN_THE_BLANK',
  'SHORT_TEXT',
  'LONG_TEXT',
  'NUMERIC',
  'RATING',
  'NPS',
  'DATE',
  'DROPDOWN',
  'RANKING',
  'MATRIX',
];
