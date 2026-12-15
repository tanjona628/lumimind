import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { Course, CourseModule, Quiz } from '../../../services/api/api.services';
import { QuizFacade } from './quiz.facade';
import { AssessmentQuestionEditorService } from '../shared/assessment-question-editor.service';
import { QuizEditorComponent, type QuizEditorAction } from './editor/quiz-editor.component';
import { QuizPreviewComponent } from './quiz-preview.component';
import { QuizQuestionSelectionComponent } from './selection/quiz-question-selection.component';
import { QuizListComponent } from './list/quiz-list.component';
import { QuizContextualBankComponent } from './contextual-bank/quiz-contextual-bank.component';
import { QuizContextualAssessmentsComponent } from './contextual-assessments/quiz-contextual-assessments.component';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog.component';
import { QuizPageManagementWorkflow } from './workflows/quiz-page-management-workflow';

@Component({
  selector: 'app-manager-quiz',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    QuizEditorComponent,
    QuizPreviewComponent,
    QuizQuestionSelectionComponent,
    QuizListComponent,
    QuizContextualBankComponent,
    QuizContextualAssessmentsComponent,
    ConfirmationDialogComponent,
  ],
  templateUrl: './quiz.page.html',
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
    `,
  ],
})
export class QuizPage extends QuizPageManagementWorkflow implements OnChanges {
  @Output() override retourCours = new EventEmitter<void>();
  @Output() override quizsModifies = new EventEmitter<void>();
  @Output() override planificationQuizDemandee = new EventEmitter<Quiz>();
  @Output() override exportDetailQcmDemandee = new EventEmitter<Quiz>();
  @Output() override demandeCreationQuizDepuisBanque = new EventEmitter<void>();
  @Output() override banqueQuestionsDemandee = new EventEmitter<void>();
  @Input() override coursContextuelId: string | null = null;
  @Input() override coursContextuelTitre: string | null = null;
  @Input() override coursModules: CourseModule[] = [];
  @Input() override banqueQuestionsParModule = true;
  @Input() override modePage: 'banque' | 'quiz' = 'banque';
  @Input() override peutExporterDetailQcm = false;
  @Input() override exportDetailQcmId: string | null = null;
  @Input() override erreurExportDetail = '';
  @Input() override demarrerCreationQuizInitiale = false;
  @Input() override titreQuizInitial = '';
  @Input() override titreIntroductionQuizInitial = '';
  questionSuppressionEnAttente: number | null = null;
  actionSuppressionEnAttente: QuizEditorAction | null = null;
  quizASupprimer: Quiz | null = null;
  @ViewChild(QuizEditorComponent)
  set quizEditorView(editor: QuizEditorComponent | undefined) {
    this.quizEditor = editor;
  }

  constructor(
    quizFacade: QuizFacade,
    questionEditor: AssessmentQuestionEditorService,
    changeDetector: ChangeDetectorRef,
  ) {
    super(quizFacade, questionEditor, changeDetector);
  }

  override traiterActionEditeur(action: QuizEditorAction): void {
    if (action.type === 'delete-question' && this.editionBanqueQuestions) {
      this.questionSuppressionEnAttente = action.index;
      return;
    }
    if (
      action.type === 'delete-question'
      || action.type === 'delete-option'
      || action.type === 'delete-matrix-element'
      || action.type === 'delete-form-field'
    ) {
      this.actionSuppressionEnAttente = action;
      return;
    }
    super.traiterActionEditeur(action);
  }

  override supprimerQuiz(quiz: Quiz): void {
    if (!this.peutGererQuiz(quiz)) return;
    this.quizASupprimer = quiz;
  }

  get messageSuppressionQuiz(): string {
    const quiz = this.quizASupprimer;
    return quiz
      ? `Voulez-vous vraiment supprimer le QCM « ${quiz.titre.trim() || 'Sans titre'} » ? Cette action est définitive.`
      : '';
  }

  annulerSuppressionQuiz(): void {
    this.quizASupprimer = null;
  }

  confirmerSuppressionQuiz(): void {
    const quiz = this.quizASupprimer;
    this.quizASupprimer = null;
    if (quiz) super.supprimerQuiz(quiz);
  }

  get messageSuppressionAction(): string {
    const action = this.actionSuppressionEnAttente;
    if (!action) return '';
    if (action.type === 'delete-question') {
      const titre = this.questions[action.index]?.title?.trim() || 'cette question';
      return `Voulez-vous vraiment supprimer « ${titre} » du QCM ? Cette action est définitive.`;
    }
    if (action.type === 'delete-option') {
      const label = action.question.options[action.index]?.label?.trim() || 'ce choix';
      return `Voulez-vous vraiment supprimer « ${label} » ? Cette action est définitive.`;
    }
    if (action.type === 'delete-matrix-element') {
      const elements = action.axis === 'row'
        ? action.question.matrixRows
        : action.question.matrixColumns;
      const label = elements[action.index]?.label?.trim()
        || (action.axis === 'row' ? 'cette ligne' : 'cette colonne');
      return `Voulez-vous vraiment supprimer « ${label} » du tableau ? Cette action est définitive.`;
    }
    if (action.type === 'delete-form-field') {
      const field = action.question.formFields.find((item) => item.id === action.fieldId);
      return `Voulez-vous vraiment supprimer « ${field?.label?.trim() || 'ce champ'} » du formulaire ? Cette action est définitive.`;
    }
    return '';
  }

  annulerSuppressionAction(): void {
    this.actionSuppressionEnAttente = null;
  }

  confirmerSuppressionAction(): void {
    const action = this.actionSuppressionEnAttente;
    this.actionSuppressionEnAttente = null;
    if (action?.type === 'delete-form-field') {
      const field = action.question.formFields.find((item) => item.id === action.fieldId);
      if (field) this.quizEditor?.confirmerSuppressionChampFormulaire(action.question, field);
      return;
    }
    if (action) super.traiterActionEditeur(action);
  }

  get messageSuppressionQuestion(): string {
    const index = this.questionSuppressionEnAttente;
    const question = index === null ? undefined : this.questions[index];
    const titre = question?.title?.trim() || 'cette question';
    return `Voulez-vous vraiment supprimer « ${titre} » de la banque de questions ? Cette action est définitive.`;
  }

  annulerSuppressionQuestion(): void {
    this.questionSuppressionEnAttente = null;
  }

  confirmerSuppressionQuestion(): void {
    const index = this.questionSuppressionEnAttente;
    this.questionSuppressionEnAttente = null;
    if (index === null || !this.questions[index]) return;
    super.traiterActionEditeur({ type: 'delete-question', index });
  }
}
