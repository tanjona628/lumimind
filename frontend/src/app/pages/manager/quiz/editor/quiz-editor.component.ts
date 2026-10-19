import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { AssessmentEditorAction } from '../../shared/assessment-editor-action';

export type QuizEditorAction =
  | AssessmentEditorAction
  | { type: 'toggle-correct-answer'; question: AssessmentQuestionDraft; optionId: string };

@Component({
  selector: 'app-quiz-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz-editor.component.html',
})
export class QuizEditorComponent {
  @Input() quizIdEnCours: string | null = null;
  @Input() quizSettings!: QuizEditorSettings;
  @Input() questions: AssessmentQuestionDraft[] = [];
  @Input() typesQuestion: Array<{ value: AssessmentQuestionType; label: string }> = [];
  @Input() cours: Course[] = [];
    @Input() coursContextuelId: string | null = null;
    @Input() coursContextuelTitre: string | null = null;
  @Input() erreur = '';
  @Input() sauvegardeEnCours = false;
  @Input() payloadQuiz!: AssessmentDraftPayload<QuizEditorSettings>;
  @Input() ongletEditeur: 'questions' | 'parametres' = 'questions';

  @Output() action = new EventEmitter<QuizEditorAction>();
  @Output() ongletEditeurChange = new EventEmitter<'questions' | 'parametres'>();

  afficherApercuJson = false;

  demander(action: QuizEditorAction): void {
    this.action.emit(action);
  }
}
