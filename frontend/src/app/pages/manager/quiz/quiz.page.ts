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
    super.traiterActionEditeur(action);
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
