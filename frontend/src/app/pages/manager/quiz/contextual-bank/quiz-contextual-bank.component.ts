import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { CourseModule, Quiz, QuizQuestion } from '../../../../services/api/api.services';
import { AssessmentOptionImageComponent } from '../../shared/assessment-option-image.component';
import { estBanqueDeQuestions, peutGererQuiz } from '../list/quiz-list-display';

export interface QuizModuleBankGroup {
  module: CourseModule;
  quizs: Quiz[];
  nombreQuestions: number;
  libelleCreationQuestions: string;
  ouvert: boolean;
}

@Component({
  selector: 'app-quiz-contextual-bank',
  standalone: true,
  imports: [CommonModule, AssessmentOptionImageComponent],
  templateUrl: './quiz-contextual-bank.component.html',
})
export class QuizContextualBankComponent {
  @Input() banqueQuestionsParModule = false;
  @Input() quizsBanqueDuCours: Quiz[] = [];
  @Input() modules: QuizModuleBankGroup[] = [];
  @Input() nombreQuestions = 0;
  @Input() libelleCreationQuestions = 'Créer des questions';
  @Input() actionQuizEnCours: string | null = null;
  @Input() titreCours: string | null = null;

  @Output() apercu = new EventEmitter<Quiz>();
  @Output() modifier = new EventEmitter<Quiz>();
  @Output() supprimer = new EventEmitter<Quiz>();
  @Output() creerQuiz = new EventEmitter<void>();
  @Output() modeCreationQuestions = new EventEmitter<{
    module: CourseModule | null;
    event: Event;
  }>();
  @Output() basculerModule = new EventEmitter<string>();

  estBanque(quiz: Quiz): boolean {
    return estBanqueDeQuestions(quiz, this.titreCours);
  }

  peutGerer(quiz: Quiz): boolean {
    return peutGererQuiz(quiz);
  }

  typeQuestion(question: QuizQuestion): string {
    return question.type ?? question.type_question;
  }
}
