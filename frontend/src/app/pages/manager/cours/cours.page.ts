import { Component, EventEmitter, Output } from '@angular/core';
import { Cours, StatutCours } from '../../../models/cours.model';

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  templateUrl: './cours.page.html',
})
export class CoursPage {
  @Output() creationDemandee = new EventEmitter<void>();

  readonly cours: Array<Cours & { image: string; categorie: string; duree: string }> = [
    {
      id: 'sec-02',
      titre: 'Habilitation Sécurité Machine',
      description: 'Les bons réflexes pour intervenir sur une machine en toute sécurité.',
      statut: 'publie',
      categorie: 'Sécurité',
      duree: '2 modules · 3 h 20',
      image:
        'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'qual-01',
      titre: 'Procédure Contrôle Produit Fini',
      description: 'Maîtrisez les contrôles qualité et les points de conformité avant expédition.',
      statut: 'publie',
      categorie: 'Qualité',
      duree: '1 module · 1 h 45',
      image:
        'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'elec-03',
      titre: 'Habilitation Électrique B1V',
      description: 'Comprendre les risques électriques et adopter les procédures d’intervention.',
      statut: 'brouillon',
      categorie: 'Habilitation',
      duree: '3 modules · 4 h 10',
      image:
        'https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'lean-04',
      titre: 'Fondamentaux de l’amélioration continue',
      description: 'Identifier les irritants du quotidien et construire des actions durables.',
      statut: 'valide-n1',
      categorie: 'Performance',
      duree: '2 modules · 2 h 30',
      image:
        'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=900&q=85',
    },
  ];
  coursFiltres = this.cours;

  rechercherCours(texte: string): void {
    const recherche = texte.trim().toLowerCase();
    this.coursFiltres = this.cours.filter((cours) =>
      `${cours.titre} ${cours.description} ${cours.categorie}`.toLowerCase().includes(recherche),
    );
  }

  libelleStatut(statut: StatutCours): string {
    return {
      brouillon: 'Brouillon',
      'valide-n1': 'Validation N1',
      evalue: 'Évaluation',
      'valide-n2': 'Validation N2',
      planifie: 'Planifié',
      publie: 'Publié',
    }[statut];
  }
}
