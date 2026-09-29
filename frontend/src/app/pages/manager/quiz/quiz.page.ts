import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface QuizCard {
  id: string;
  titre: string;
  categorie: string;
  statut: 'Publié' | 'Brouillon' | 'À valider';
  niveau: 'Débutant' | 'Intermédiaire' | 'Avancé';
  questions: number;
  duree: string;
  dernierMiseAJour: string;
  participants: number;
  scoreMoyen: number;
  accent: string;
}

@Component({
  selector: 'app-manager-quiz',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './quiz.page.html',
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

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
      transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease;
    }

    .quiz-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 20px 34px -24px rgba(30, 30, 30, 0.32);
      border-color: rgba(146, 196, 164, 0.9);
    }
  `],
})
export class QuizPage {
  recherche = '';
  filtreActif = 'Tous';
  filtres = ['Tous', 'Sécurité', 'Qualité', 'Habilitation', 'Performance', 'Logistique', 'Production', 'RH & Environnement'];

  readonly quizs: QuizCard[] = [
    {
      id: 'q-102',
      titre: 'Diagnostic sécurité des process',
      categorie: 'Sécurité',
      statut: 'Publié',
      niveau: 'Intermédiaire',
      questions: 18,
      duree: '12 min',
      dernierMiseAJour: 'Il y a 2 jours',
      participants: 248,
      scoreMoyen: 86,
      accent: 'bg-[#DFF7E5]',
    },
    {
      id: 'q-208',
      titre: 'Formation qualité et conformité',
      categorie: 'Qualité',
      statut: 'À valider',
      niveau: 'Avancé',
      questions: 24,
      duree: '18 min',
      dernierMiseAJour: 'Hier',
      participants: 134,
      scoreMoyen: 79,
      accent: 'bg-[#EAF6EE]',
    },
    {
      id: 'q-320',
      titre: 'Evaluation des compétences terrain',
      categorie: 'Compétences',
      statut: 'Brouillon',
      niveau: 'Débutant',
      questions: 12,
      duree: '8 min',
      dernierMiseAJour: 'Il y a 5 jours',
      participants: 52,
      scoreMoyen: 71,
      accent: 'bg-[#F3F7F3]',
    },
    {
      id: 'q-445',
      titre: 'Quiz onboarding employé',
      categorie: 'Onboarding',
      statut: 'Publié',
      niveau: 'Débutant',
      questions: 9,
      duree: '6 min',
      dernierMiseAJour: 'Cette semaine',
      participants: 312,
      scoreMoyen: 91,
      accent: 'bg-[#E6F9EA]',
    },
    {
      id: 'q-510',
      titre: 'Vérification des procédures de maintenance',
      categorie: 'Maintenance',
      statut: 'Publié',
      niveau: 'Avancé',
      questions: 20,
      duree: '15 min',
      dernierMiseAJour: 'Il y a 4 jours',
      participants: 198,
      scoreMoyen: 83,
      accent: 'bg-[#E2F3F1]',
    },
    {
      id: 'q-620',
      titre: 'Test de compréhension de la culture qualité',
      categorie: 'Qualité',
      statut: 'À valider',
      niveau: 'Intermédiaire',
      questions: 14,
      duree: '10 min',
      dernierMiseAJour: 'Cette semaine',
      participants: 110,
      scoreMoyen: 76,
      accent: 'bg-[#F5F0E3]',
    },
    {
      id: 'q-730',
      titre: 'Connaissance des risques environnementaux',
      categorie: 'Environnement',
      statut: 'Brouillon',
      niveau: 'Débutant',
      questions: 11,
      duree: '7 min',
      dernierMiseAJour: 'Il y a 8 jours',
      participants: 48,
      scoreMoyen: 69,
      accent: 'bg-[#EDF3EF]',
    },
    {
      id: 'q-845',
      titre: 'Synthèse des compétences de terrain',
      categorie: 'Compétences',
      statut: 'Publié',
      niveau: 'Intermédiaire',
      questions: 16,
      duree: '11 min',
      dernierMiseAJour: 'Hier',
      participants: 267,
      scoreMoyen: 88,
      accent: 'bg-[#DCF6E4]',
    },
    {
      id: 'q-910',
      titre: 'Quiz de sensibilisation au numérique',
      categorie: 'Digital',
      statut: 'Publié',
      niveau: 'Débutant',
      questions: 8,
      duree: '5 min',
      dernierMiseAJour: 'Il y a 1 jour',
      participants: 180,
      scoreMoyen: 90,
      accent: 'bg-[#E3F7EC]',
    },
    {
      id: 'q-1020',
      titre: 'Évaluation de la gestion des priorités',
      categorie: 'Pilotage',
      statut: 'Brouillon',
      niveau: 'Avancé',
      questions: 19,
      duree: '14 min',
      dernierMiseAJour: 'Il y a 6 jours',
      participants: 63,
      scoreMoyen: 74,
      accent: 'bg-[#F2F7F1]',
    },
  ];

  get quizsFiltres(): QuizCard[] {
    const terme = this.recherche.trim().toLowerCase();
    return this.quizs.filter((quiz) => {
      const branche = this.getBranche(quiz.categorie);
      const matchFiltre = this.filtreActif === 'Tous' || branche === this.filtreActif;
      const matchRecherche = !terme || `${quiz.titre} ${quiz.categorie} ${quiz.niveau}`.toLowerCase().includes(terme);
      return matchFiltre && matchRecherche;
    });
  }

  getBranche(categorie: string): string {
    const map: Record<string, string> = {
      Sécurité: 'Sécurité',
      Qualité: 'Qualité',
      Compétences: 'Habilitation',
      Onboarding: 'Habilitation',
      Maintenance: 'Production',
      Environnement: 'RH & Environnement',
      Digital: 'Production',
      Pilotage: 'Production',
    };

    return map[categorie] ?? 'Production';
  }

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
  }

  getStatutClass(statut: QuizCard['statut']): string {
    switch (statut) {
      case 'Publié':
        return 'bg-[#DFF7E5] text-[#1E1E1E]';
      case 'À valider':
        return 'bg-[#FFF1D6] text-[#6E4B00]';
      default:
        return 'bg-[#EEF3EF] text-[#3E4D47]';
    }
  }
}
