import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { AssessmentEditorAction } from '../../shared/assessment-editor-action';
import { QuizAudienceSelectorComponent } from './quiz-audience-selector.component';

export type QuizEditorAction =
  | AssessmentEditorAction
  | { type: 'toggle-correct-answer'; question: AssessmentQuestionDraft; optionId: string };

@Component({
  selector: 'app-quiz-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, QuizAudienceSelectorComponent],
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
  @Input() ongletEditeur: 'questions' | 'parametres' = 'questions';
  @Output() action = new EventEmitter<QuizEditorAction>();
  @Output() ongletEditeurChange = new EventEmitter<'questions' | 'parametres'>();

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

  typeQuestionDisponible(type: AssessmentQuestionType): boolean {
    return this.typesQuestion.some((questionType) => questionType.value === type);
  }

  colonneCorrecte(question: AssessmentQuestionDraft, rowId: string): string {
    return question.correctMatrix?.[rowId] ?? '';
  }

  definirColonneCorrecte(
    question: AssessmentQuestionDraft,
    rowId: string,
    columnId: string,
  ): void {
    question.correctMatrix ??= {};
    if (columnId) {
      question.correctMatrix[rowId] = columnId;
    } else {
      delete question.correctMatrix[rowId];
    }
  }

  demander(action: QuizEditorAction): void {
    this.action.emit(action);
  }
}
