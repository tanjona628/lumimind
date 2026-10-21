import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AssessmentDraftPayload,
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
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
  @Input() coursModules: CourseModule[] = [];
    @Input() coursContextuelId: string | null = null;
    @Input() coursContextuelTitre: string | null = null;
  @Input() erreur = '';
  @Input() sauvegardeEnCours = false;
  @Input() payloadQuiz!: AssessmentDraftPayload<QuizEditorSettings>;
  @Input() ongletEditeur: 'questions' | 'parametres' = 'questions';

  @Output() action = new EventEmitter<QuizEditorAction>();
  @Output() ongletEditeurChange = new EventEmitter<'questions' | 'parametres'>();

  afficherApercuJson = false;
  formulaireQuestionOuvert = false;

  nouvelleQuestion(moduleId: string): void {
    this.quizSettings.moduleId = moduleId;
    this.formulaireQuestionOuvert = true;
    this.action.emit({ type: 'add-question', questionType: 'SINGLE_CHOICE' });
  }

  nouvelleQuestionCourante(): void {
    this.nouvelleQuestion(this.quizSettings.moduleId ?? '');
  }

  fermerFormulaireQuestion(): void {
    this.formulaireQuestionOuvert = false;
  }

  demander(action: QuizEditorAction): void {
    this.action.emit(action);
  }
}
