import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { Quiz } from '../../../../services/api/api.services';
import {
  estBanqueDeQuestions,
  libelleStatutQuiz,
  peutGererQuiz,
} from '../list/quiz-list-display';

@Component({
  selector: 'app-quiz-contextual-assessments',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './quiz-contextual-assessments.component.html',
})
export class QuizContextualAssessmentsComponent {
  @Input() quizs: Quiz[] = [];
  @Input() peutCreerQuiz = false;
  @Input() libelleCreation = 'Créer un QCM';
  @Input() peutExporterDetailQcm = false;
  @Input() exportDetailQcmId: string | null = null;
  @Input() erreurExportDetail = '';
  @Input() actionQuizEnCours: string | null = null;
  @Input() banqueQuestionsParModule = false;
  @Input() titreCours: string | null = null;

  @Output() creerQuiz = new EventEmitter<void>();
  @Output() exporterDetail = new EventEmitter<Quiz>();
  @Output() apercu = new EventEmitter<Quiz>();
  @Output() planifier = new EventEmitter<Quiz>();
  @Output() modifier = new EventEmitter<Quiz>();
  @Output() supprimer = new EventEmitter<Quiz>();
  @Output() depublier = new EventEmitter<Quiz>();
  @Output() dupliquer = new EventEmitter<Quiz>();

  libelleStatut(statut: string): string {
    return libelleStatutQuiz(statut);
  }

  estBanque(quiz: Quiz): boolean {
    return estBanqueDeQuestions(quiz, this.titreCours);
  }

  peutGerer(quiz: Quiz): boolean {
    return peutGererQuiz(quiz);
  }
}
