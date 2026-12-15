import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AssessmentQuestionDraft,
  QuizEditorSettings,
} from '../../../../services/api/api.services';
import { libelleReponseBrouillon } from '../domain/quiz-question-labels';
import { QuestionBanqueEntry } from '../domain/quiz-question-copy';
import {
  pointsAttribuesQuestion,
  totalPointsAttribues,
} from '../domain/quiz-scoring';

@Component({
  selector: 'app-quiz-question-selection',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz-question-selection.component.html',
})
export class QuizQuestionSelectionComponent {
  private focusTitreAuRendu = false;

  @Input() quizCreationModuleId: string | null = null;
  @Input() creationQuizCoursOuverte = false;
  @Input() titreModule = '';
  @Input() coursContextuelId: string | null = null;
  @Input() coursContextuelTitre: string | null = null;
  @Input() banqueQuestionsParModule = true;
  @Input() entreesDisponibles: QuestionBanqueEntry[] = [];
  @Input() questionsSelectionnees = new Map<string, AssessmentQuestionDraft>();
  @Input() questions: AssessmentQuestionDraft[] = [];
  @Input() quizSettings!: QuizEditorSettings;
  @Input() editionTitreQuizOuverte = false;
  @Input() erreurBareme = '';
  @Input() erreur = '';

  @Output() retour = new EventEmitter<void>();
  @Output() questionSelectionChange = new EventEmitter<{
    entry: QuestionBanqueEntry;
    checked: boolean;
  }>();
  @Output() selectionGlobaleChange = new EventEmitter<boolean>();
  @Output() editionTitreChange = new EventEmitter<boolean>();
  @Output() noteMaximaleChange = new EventEmitter<void>();
  @Output() noteSeuilAccepteChange = new EventEmitter<void>();
  @Output() pointsQuestionChange = new EventEmitter<{
    question: AssessmentQuestionDraft;
    points: number;
  }>();
  @Output() nouvelleQuestion = new EventEmitter<void>();

  @ViewChild('titreQuizInput')
  set titreQuizInput(element: ElementRef<HTMLInputElement> | undefined) {
    if (!element || !this.focusTitreAuRendu) return;
    this.focusTitreAuRendu = false;
    element.nativeElement.focus();
    element.nativeElement.select();
  }

  basculerEditionTitre(): void {
    const ouvrir = !this.editionTitreQuizOuverte;
    this.focusTitreAuRendu = ouvrir;
    this.editionTitreChange.emit(ouvrir);
  }

  get toutesQuestionsSelectionnees(): boolean {
    return (
      this.entreesDisponibles.length > 0 &&
      this.entreesDisponibles.every((entry) => this.questionsSelectionnees.has(entry.key))
    );
  }

  get selectionPartielle(): boolean {
    const nombreSelectionne = this.entreesDisponibles.filter((entry) =>
      this.questionsSelectionnees.has(entry.key),
    ).length;
    return nombreSelectionne > 0 && nombreSelectionne < this.entreesDisponibles.length;
  }

  pointsAttribues(question: AssessmentQuestionDraft): number {
    return pointsAttribuesQuestion(
      question,
      this.quizSettings.questionPoints,
      this.quizSettings.scoreMode === 'RANDOM',
    );
  }

  totalPoints(): number {
    return totalPointsAttribues(
      this.questions,
      this.quizSettings.questionPoints,
      this.quizSettings.scoreMode === 'RANDOM',
    );
  }

  maxPoints(question: AssessmentQuestionDraft): number {
    const maxScore = Number(this.quizSettings.maxScore ?? 20);
    return Math.max(0.01, maxScore - this.totalPoints() + this.pointsAttribues(question));
  }

  libelleReponse(question: AssessmentQuestionDraft): string {
    return libelleReponseBrouillon(question);
  }
}
