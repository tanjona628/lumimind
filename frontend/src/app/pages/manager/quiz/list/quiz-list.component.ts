import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Course, ParametrageOption, Quiz } from '../../../../services/api/api.services';
import {
  categorieQuiz,
  classeStatutQuiz,
  estBanqueDeQuestions,
  libelleNiveauQuiz,
  libelleStatutQuiz,
  peutGererQuiz,
  sourceQuiz,
} from './quiz-list-display';

@Component({
  selector: 'app-quiz-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz-list.component.html',
  styles: [
    `
      .qa-grid {
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      }

      .chip {
        transition: all 180ms ease;
      }

      .chip.is-active {
        background: linear-gradient(180deg, rgba(175, 236, 200, 0.48), rgba(175, 236, 200, 0.2));
        border-color: rgba(117, 180, 134, 0.9);
        color: #1e1e1e;
        box-shadow: 0 10px 22px -18px rgba(45, 122, 82, 0.52);
      }

      .quiz-card {
        transition:
          transform 180ms ease,
          box-shadow 180ms ease,
          border-color 180ms ease;
      }

      .quiz-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 20px 34px -24px rgba(30, 30, 30, 0.32);
        border-color: rgba(146, 196, 164, 0.9);
      }
    `,
  ],
})
export class QuizListComponent {
  @Input() quizs: Quiz[] = [];
  @Input() processusOptions: ParametrageOption[] = [];
  @Input() courses: Course[] = [];
  @Input() chargement = false;
  @Input() erreurChargement = '';
  @Input() actionQuizEnCours: string | null = null;
  @Input() titreCoursContextuel: string | null = null;

  filtreActif = 'Tous';
  recherche = '';

  @Output() apercu = new EventEmitter<Quiz>();
  @Output() modifier = new EventEmitter<Quiz>();
  @Output() supprimer = new EventEmitter<Quiz>();
  @Output() depublier = new EventEmitter<Quiz>();

  get filtres(): string[] {
    return ['Tous', 'Cours', 'Autres', ...this.processusOptions.map((option) => option.label)];
  }

  get quizsFiltres(): Quiz[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.quizs.filter((quiz) => {
      const branche = categorieQuiz(quiz);
      const matchFiltre = this.filtreActif === 'Tous' || branche === this.filtreActif;
      const matchRecherche =
        !terme ||
        `${quiz.titre} ${quiz.description ?? ''} ${branche} ${libelleNiveauQuiz(quiz.niveau)}`
          .toLowerCase()
          .includes(terme);
      return matchFiltre && matchRecherche;
    });
  }

  categorie(quiz: Quiz): string {
    return categorieQuiz(quiz);
  }

  libelleNiveau(quiz: Quiz): string {
    return libelleNiveauQuiz(quiz.niveau);
  }

  libelleStatut(quiz: Quiz): string {
    return libelleStatutQuiz(quiz.statut);
  }

  classeStatut(quiz: Quiz): string {
    return classeStatutQuiz(quiz.statut);
  }

  source(quiz: Quiz): string {
    return sourceQuiz(quiz, this.courses);
  }

  peutGerer(quiz: Quiz): boolean {
    return peutGererQuiz(quiz);
  }

  estBanque(quiz: Quiz): boolean {
    return estBanqueDeQuestions(quiz, this.titreCoursContextuel);
  }
}
