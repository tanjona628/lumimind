import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface SondageCard {
  id: string;
  titre: string;
  categorie: string;
  statut: 'Actif' | 'Brouillon' | 'Archivé';
  questions: number;
  participants: number;
  tauxReponse: number;
  dernierMiseAJour: string;
  accent: string;
}

@Component({
  selector: 'app-manager-sondage',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sondage.page.html',
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .sondage-grid {
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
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

    .sondage-card {
      transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease;
    }

    .sondage-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 20px 34px -24px rgba(30, 30, 30, 0.32);
      border-color: rgba(146, 196, 164, 0.9);
    }
  `],
})
export class SondagePage {
  recherche = '';
  filtreActif = 'Tous';
  filtres = ['Tous', 'Sécurité', 'Qualité', 'Habilitation', 'Performance', 'Logistique', 'Production', 'RH & Environnement'];

  readonly sondages: SondageCard[] = [
    {
      id: 's-101',
      titre: 'Satisfaction formation sécurité',
      categorie: 'Sécurité',
      statut: 'Actif',
      questions: 8,
      participants: 184,
      tauxReponse: 92,
      dernierMiseAJour: 'Il y a 3 jours',
      accent: 'bg-[#DFF7E5]',
    },
    {
      id: 's-204',
      titre: 'Évaluation parcours qualité',
      categorie: 'Qualité',
      statut: 'Brouillon',
      questions: 6,
      participants: 71,
      tauxReponse: 68,
      dernierMiseAJour: 'Hier',
      accent: 'bg-[#EAF6EE]',
    },
    {
      id: 's-318',
      titre: 'Sondage onboarding nouveaux apprenants',
      categorie: 'Onboarding',
      statut: 'Actif',
      questions: 10,
      participants: 206,
      tauxReponse: 87,
      dernierMiseAJour: 'Cette semaine',
      accent: 'bg-[#E6F9EA]',
    },
    {
      id: 's-415',
      titre: 'Analyse de la perception du manager',
      categorie: 'Pilotage',
      statut: 'Archivé',
      questions: 5,
      participants: 34,
      tauxReponse: 61,
      dernierMiseAJour: 'Il y a 2 semaines',
      accent: 'bg-[#F3F7F3]',
    },
    {
      id: 's-520',
      titre: 'Évaluation des sessions terrain',
      categorie: 'Production',
      statut: 'Actif',
      questions: 7,
      participants: 132,
      tauxReponse: 89,
      dernierMiseAJour: 'Il y a 5 jours',
      accent: 'bg-[#E6F3EC]',
    },
    {
      id: 's-630',
      titre: 'Perception des parcours de formation',
      categorie: 'Formation',
      statut: 'Brouillon',
      questions: 9,
      participants: 96,
      tauxReponse: 72,
      dernierMiseAJour: 'Cette semaine',
      accent: 'bg-[#F1F7F3]',
    },
    {
      id: 's-740',
      titre: 'Sondage sur la communication interne',
      categorie: 'RH',
      statut: 'Actif',
      questions: 6,
      participants: 164,
      tauxReponse: 90,
      dernierMiseAJour: 'Hier',
      accent: 'bg-[#EAF6EE]',
    },
    {
      id: 's-860',
      titre: 'Retour sur les ateliers de sensibilisation',
      categorie: 'Environnement',
      statut: 'Archivé',
      questions: 4,
      participants: 58,
      tauxReponse: 64,
      dernierMiseAJour: 'Il y a 1 mois',
      accent: 'bg-[#F4F8F4]',
    },
    {
      id: 's-970',
      titre: 'Satisfaction sur les outils de travail',
      categorie: 'Digital',
      statut: 'Actif',
      questions: 7,
      participants: 221,
      tauxReponse: 94,
      dernierMiseAJour: 'Il y a 2 jours',
      accent: 'bg-[#E5F3EB]',
    },
    {
      id: 's-1080',
      titre: 'Retour sur le parcours de mise à niveau',
      categorie: 'Formation',
      statut: 'Brouillon',
      questions: 8,
      participants: 88,
      tauxReponse: 70,
      dernierMiseAJour: 'Il y a 4 jours',
      accent: 'bg-[#F1F8F2]',
    },
  ];

  get sondagesFiltres(): SondageCard[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.sondages.filter((sondage) => {
      const branche = this.getBranche(sondage.categorie);
      const matchFiltre = this.filtreActif === 'Tous' || branche === this.filtreActif;
      const matchRecherche = !terme || `${sondage.titre} ${sondage.categorie}`.toLowerCase().includes(terme);
      return matchFiltre && matchRecherche;
    });
  }

  getBranche(categorie: string): string {
    const map: Record<string, string> = {
      Sécurité: 'Sécurité',
      Qualité: 'Qualité',
      Onboarding: 'Habilitation',
      Pilotage: 'Production',
      Production: 'Production',
      Formation: 'Habilitation',
      RH: 'RH & Environnement',
      Environnement: 'RH & Environnement',
      Digital: 'Production',
    };

    return map[categorie] ?? 'Production';
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
  }

  getStatutClass(statut: SondageCard['statut']): string {
    switch (statut) {
      case 'Actif':
        return 'bg-[#DFF7E5] text-[#1E1E1E]';
      case 'Brouillon':
        return 'bg-[#FFF1D6] text-[#6E4B00]';
      default:
        return 'bg-[#EEF3EF] text-[#3E4D47]';
    }
  }
}
