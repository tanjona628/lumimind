import { NgClass } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FILTRES_CONTENU, branche, filtrerParBranche } from '../shared/contenu-filtres';
import {
  SONDAGES_APERCU,
  SondageApercu,
  StatutSondage,
  classeStatut,
} from './data/sondages-apercu';

@Component({
  selector: 'app-manager-sondage',
  standalone: true,
  imports: [FormsModule, NgClass],
  templateUrl: './sondage.page.html',
  styleUrl: './sondage.page.css',
})
export class SondagePage {
  readonly filtres = FILTRES_CONTENU;
  readonly sondages = SONDAGES_APERCU;

  recherche = '';
  filtreActif = 'Tous';

  get sondagesFiltres(): SondageApercu[] {
    return filtrerParBranche(
      this.sondages,
      this.filtreActif,
      this.recherche,
      (sondage) => `${sondage.titre} ${sondage.categorie}`,
    );
  }

  getBranche(categorie: string): string {
    return branche(categorie);
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
  }

  getStatutClass(statut: StatutSondage): string {
    return classeStatut(statut);
  }
}
