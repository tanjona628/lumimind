import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AssessmentQuestionDraft,
  AssessmentQuestionType,
  Course,
  CourseModule,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { AssessmentQuestionEditorService } from '../../shared/assessment-question-editor.service';
import { AssessmentEditorAction } from '../../shared/assessment-editor-action';
import { QuizAudienceSelectorComponent } from './quiz-audience-selector.component';

export type QuizEditorAction =
  | AssessmentEditorAction
  | { type: 'select-questions' }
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
  @Input() banqueQuestionsParModule = true;
  @Input() modeBanqueQuestions = false;
  @Input() erreur = '';
  @Input() erreurBareme = '';
  @Input() baremeValide = false;
  @Input() sauvegardeEnCours = false;
  @Input() ongletEditeur: 'questions' | 'parametres' = 'questions';
  @Output() action = new EventEmitter<QuizEditorAction>();
  @Output() ongletEditeurChange = new EventEmitter<'questions' | 'parametres'>();
  @Output() scoreConfigurationChange = new EventEmitter<void>();
  @Output() noteSeuilAccepteChange = new EventEmitter<void>();
  @Output() scoreQuestionChange = new EventEmitter<{
    question: AssessmentQuestionDraft;
    points: number;
  }>();

  constructor(private readonly questionEditor: AssessmentQuestionEditorService) {}

  @ViewChildren('questionEnonce')
  questionEnonces!: QueryList<ElementRef<Pick<HTMLTextAreaElement, 'focus'>>>;

  formulaireQuestionOuvert = false;

  get titreFormulaire(): string {
    if (this.modeBanqueQuestions) {
      return this.quizIdEnCours ? 'Modifier les questions' : 'Nouvelle question';
    }
    return this.quizIdEnCours ? 'Modifier le brouillon' : 'Nouveau QCM';
  }

  nouvelleQuestion(moduleId: string): void {
    this.quizSettings.moduleId = moduleId;
    this.formulaireQuestionOuvert = true;
    this.demander({ type: 'add-question', questionType: 'SINGLE_CHOICE' });
  }

  nouvelleQuestionCourante(): void {
    this.nouvelleQuestion(this.quizSettings.moduleId ?? '');
  }

  fermerFormulaireQuestion(): void {
    this.formulaireQuestionOuvert = false;
  }

  focusDernierEnonce(): void {
    this.questionEnonces?.last?.nativeElement.focus();
  }

  typeQuestionDisponible(type: AssessmentQuestionType): boolean {
    return this.typesQuestion.some((questionType) => questionType.value === type);
  }

  colonneCorrecte(question: AssessmentQuestionDraft, rowId: string): string {
    return question.correctMatrix?.[rowId] ?? '';
  }

  pointsAttribuesQuestion(question: AssessmentQuestionDraft): number {
    return this.quizSettings.questionPoints?.[question.id] ?? question.points;
  }

  retourIncorrectAvecBonneReponse(question: AssessmentQuestionDraft): string {
    return this.questionEditor.retourIncorrectAvecBonneReponse(question);
  }

  totalPointsAttribues(): number {
    return this.questions.reduce(
      (total, question) => total + this.pointsAttribuesQuestion(question),
      0,
    );
  }

  modifierPointsQuestion(question: AssessmentQuestionDraft, value: string | number): void {
    const points = Number(value);
    if (!Number.isFinite(points)) return;
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    const totalPropose = this.totalPointsAttribues() - this.pointsAttribuesQuestion(question) + points;
    if (points > maxScore || totalPropose > maxScore + 0.000001) {
      this.erreurBareme = `Le total des points (${totalPropose.toLocaleString('fr-FR')}) dépasserait la note maximale configurée (${maxScore.toLocaleString('fr-FR')}).`;
      return;
    }
    this.erreurBareme = '';
    this.scoreQuestionChange.emit({ question, points });
  }

  maxPointsQuestion(question: AssessmentQuestionDraft): number {
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    return Math.max(0.01, maxScore - this.totalPointsAttribues() + this.pointsAttribuesQuestion(question));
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
    if (action.type === 'add-question') {
      queueMicrotask(() => {
        requestAnimationFrame(() => this.focusDernierEnonce());
      });
    }
  }
}
