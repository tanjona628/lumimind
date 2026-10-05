import { Component, EventEmitter, Output } from '@angular/core';

import { StatutCours } from '../../../models/cours.model';
import {
  COURS_APERCU,
  CoursApercu,
  FILTRES_COURS,
  LIBELLES_STATUT,
} from './data/cours-apercu';
import { branche, filtrerParBranche } from '../shared/contenu-filtres';

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  templateUrl: './cours.page.html',
})
export class CoursPage {
  @Output() creationDemandee = new EventEmitter<void>();

  readonly filtres = FILTRES_COURS;
  readonly cours = COURS_APERCU;

  filtreActif = 'Tous';
  recherche = '';
  selectedCourse: CoursApercu | null = null;

  get coursFiltres(): CoursApercu[] {
    return filtrerParBranche(
      this.cours,
      this.filtreActif,
      this.recherche,
      (cours) => `${cours.titre} ${cours.description} ${cours.categorie}`,
    );
  }

  getBranche(categorie: string): string {
    return branche(categorie);
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
    this.selectedCourse = null;
  }

  rechercherCours(texte: string): void {
    this.recherche = texte.trim();
  }

  ouvrirCours(cours: CoursApercu): void {
    this.selectedCourse = cours;
  }

  fermerDetail(): void {
    this.selectedCourse = null;
  }

  libelleStatut(statut: StatutCours): string {
    return LIBELLES_STATUT[statut];
  }
}
