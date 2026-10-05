import { NgClass } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FILTRES_CONTENU, branche, filtrerParBranche } from '../shared/contenu-filtres';
import { QUIZS_APERCU, QuizApercu, StatutQuiz, classeStatut } from './data/quizs-apercu';

@Component({
  selector: 'app-manager-quiz',
  standalone: true,
  imports: [FormsModule, NgClass],
  templateUrl: './quiz.page.html',
  styleUrl: './quiz.page.css',
})
export class QuizPage {
  readonly filtres = FILTRES_CONTENU;
  readonly quizs = QUIZS_APERCU;

  recherche = '';
  filtreActif = 'Tous';

  get quizsFiltres(): QuizApercu[] {
    return filtrerParBranche(
      this.quizs,
      this.filtreActif,
      this.recherche,
      (quiz) => `${quiz.titre} ${quiz.categorie} ${quiz.niveau}`,
    );
  }

  getBranche(categorie: string): string {
    return branche(categorie);
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
  }

  getStatutClass(statut: StatutQuiz): string {
    return classeStatut(statut);
  }
}
