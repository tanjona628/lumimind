import { Component, EventEmitter, Output } from '@angular/core';
import { Cours, StatutCours } from '../../../models/cours.model';

type ModuleCours = {
  titre: string;
  duree: string;
  items: string[];
};

type CoursDetail = Cours & {
  image: string;
  categorie: string;
  duree: string;
  objectifs?: string[];
  modules?: ModuleCours[];
  progress?: number;
};

@Component({
  selector: 'app-manager-cours',
  standalone: true,
  templateUrl: './cours.page.html',
})
export class CoursPage {
  @Output() creationDemandee = new EventEmitter<void>();

  filtreActif = 'Tous';
  readonly filtres = ['Tous', 'Sécurité', 'Qualité', 'Habilitation', 'Performance', 'Logistique', 'Production', 'RH & Environnement'];

  selectedCourse: CoursDetail | null = null;

  readonly cours: CoursDetail[] = [
    {
      id: 'sec-02',
      titre: 'Habilitation Sécurité Machine',
      description: 'Les bons réflexes pour intervenir sur une machine en toute sécurité.',
      statut: 'publie',
      categorie: 'Sécurité',
      duree: '2 modules · 3 h 20',
      progress: 72,
      objectifs: ['Identifier les risques de machine', 'Appliquer les consignes de sécurité', 'Réaliser un arrêt de machine conforme'],
      modules: [
        { titre: 'Risques et prévention', duree: '40 min', items: ['Analyse des zones de danger', 'Vérification des dispositifs de protection', 'Règles de signalisation'] },
        { titre: 'Procédure d’intervention', duree: '1 h 20', items: ['Arrêt sécurisé', 'Vérification de l’énergie', 'Retour en service'] },
      ],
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
      progress: 58,
      objectifs: ['Contrôler les points de conformité', 'Valider les écarts de production', 'Documenter les conclusions'],
      modules: [
        { titre: 'Points de contrôle', duree: '40 min', items: ['Dimensions et tolérances', 'État visuel', 'Traçabilité'] },
        { titre: 'Écarts et reporting', duree: '1 h 05', items: ['Analyse d’écart', 'Rédaction du rapport', 'Décision de conformité'] },
      ],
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
      progress: 33,
      objectifs: ['Identifier les tensions et risques', 'Sécuriser la zone de travail', 'Suivre la procédure de consignation'],
      modules: [
        { titre: 'Risque électrique', duree: '50 min', items: ['Tensions et courant', 'Périmètre de sécurité', 'Équipements de protection'] },
        { titre: 'Consignation', duree: '1 h 10', items: ['Isolement', 'Etiquetage', 'Vérification de l’absence de tension'] },
        { titre: 'Retour en service', duree: '1 h 30', items: ['Remise en tension', 'Contrôle final', 'Clôture de la procédure'] },
      ],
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
      progress: 46,
      objectifs: ['Repérer les points de friction', 'Prioriser les actions de correction', 'Mesurer l’impact sur les performances'],
      modules: [
        { titre: 'Diagnostic', duree: '40 min', items: ['Cartographie des irritants', 'Analyse des causes', 'Choix des priorités'] },
        { titre: 'Action et suivi', duree: '1 h 10', items: ['Mise en place d’actions', 'Suivi des indicateurs', 'Validation des gains'] },
      ],
      image:
        'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'log-05',
      titre: 'Gestion des stocks et traçabilité',
      description: 'Suivre les mouvements de stock et garantir la traçabilité des matières et produits.',
      statut: 'planifie',
      categorie: 'Logistique',
      duree: '2 modules · 2 h 05',
      progress: 22,
      objectifs: ['Suivre les mouvements de stock', 'Valider la traçabilité', 'Rendre compte des écarts'],
      modules: [
        { titre: 'Mouvements et réception', duree: '45 min', items: ['Réception', 'Répartition', 'Contrôle des quantités'] },
        { titre: 'Traçabilité', duree: '1 h 20', items: ['Historique', 'Lot et date', 'Relance des écarts'] },
      ],
      image:
        'https://images.unsplash.com/photo-1520607162513-77705c0f0d4a?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'prod-06',
      titre: 'Pilotage des indicateurs de production',
      description: 'Interpréter les KPIs de production et piloter les écarts avec méthode.',
      statut: 'evalue',
      categorie: 'Production',
      duree: '3 modules · 3 h 40',
      progress: 64,
      objectifs: ['Lire les KPIs', 'Analyser les écarts', 'Piloter les actions correctives'],
      modules: [
        { titre: 'KPI de production', duree: '50 min', items: ['Disponibilité', 'Qualité', 'OEE'] },
        { titre: 'Écarts et actions', duree: '1 h 30', items: ['Classement des écarts', 'Plan d’action', 'Validation'] },
        { titre: 'Pilotage', duree: '1 h 20', items: ['Tableau de bord', 'Suivi hebdo', 'Communication'] },
      ],
      image:
        'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'soft-07',
      titre: 'Communication et gestion d’équipe',
      description: 'Mieux collaborer, animer des échanges et soutenir les équipes de terrain.',
      statut: 'valide-n2',
      categorie: 'RH',
      duree: '1 module · 1 h 15',
      progress: 81,
      objectifs: ['Mieux communiquer', 'Animer un échange collectif', 'Fixer des priorités simples'],
      modules: [
        { titre: 'Communication', duree: '35 min', items: ['Clarté du message', 'Écoute active', 'Feedback'] },
        { titre: 'Animation d’équipe', duree: '40 min', items: ['Cadence de réunion', 'Synthèse', 'Suivi'] },
      ],
      image:
        'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'env-08',
      titre: 'Sensibilisation environnement et déchets',
      description: 'Comprendre les enjeux écologiques et adopter les bonnes consignes sur site.',
      statut: 'publie',
      categorie: 'Environnement',
      duree: '2 modules · 2 h 50',
      progress: 68,
      objectifs: ['Identifier les sources de déchets', 'Adopter les bons gestes', 'Participer aux actions de prévention'],
      modules: [
        { titre: 'Déchets et tri', duree: '45 min', items: ['Types de déchets', 'Tri à la source', 'Bonnes pratiques'] },
        { titre: 'Prévention', duree: '1 h 15', items: ['Sensibilisation', 'Signalétique', 'Mise en œuvre'] },
      ],
      image:
        'https://images.unsplash.com/photo-1492496913980-501348b61469?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'safety-09',
      titre: 'Prévention des chutes et gestes sûrs',
      description: 'Acquérir les bons gestes, repérer les risques et sécuriser les zones de travail.',
      statut: 'publie',
      categorie: 'Sécurité',
      duree: '1 module · 1 h 30',
      progress: 74,
      objectifs: ['Repérer les situations à risque', 'Adopter les bons gestes', 'Sécuriser ses déplacements'],
      modules: [
        { titre: 'Risques de chutes', duree: '35 min', items: ['Mise en évidence des zones', 'Chaussures et équipements', 'Bonnes habitudes'] },
        { titre: 'Geste sûr', duree: '55 min', items: ['Prise d’information', 'Sécurisation du trajet', 'Retour d’expérience'] },
      ],
      image:
        'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=900&q=85',
    },
    {
      id: 'erp-10',
      titre: 'Utilisation du système ERP de production',
      description: 'Apprendre la saisie, le suivi des commandes et les bons usages de l’outil ERP.',
      statut: 'brouillon',
      categorie: 'Outils',
      duree: '3 modules · 3 h 05',
      progress: 18,
      objectifs: ['Naviguer dans l’ERP', 'Saisir les commandes', 'Suivre les stocks et livraisons'],
      modules: [
        { titre: 'Navigation', duree: '40 min', items: ['Menu', 'Fiches', 'Recherche'] },
        { titre: 'Commandes', duree: '1 h 15', items: ['Créer', 'Valider', 'Suivre'] },
        { titre: 'Suivi', duree: '1 h 10', items: ['Stock', 'Livraison', 'Historique'] },
      ],
      image:
        'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=900&q=85',
    },
  ];
  get coursFiltres(): CoursDetail[] {
    const recherche = this.recherche.trim().toLowerCase();
    return this.cours.filter((cours) => {
      const branche = this.getBranche(cours.categorie);
      const matchFiltre = this.filtreActif === 'Tous' || branche === this.filtreActif;
      const matchRecherche = !recherche || `${cours.titre} ${cours.description} ${cours.categorie}`.toLowerCase().includes(recherche);
      return matchFiltre && matchRecherche;
    });
  }

  recherche = '';

  setFiltre(filtre: string): void {
    this.filtreActif = filtre;
    this.selectedCourse = null;
  }

  getBranche(categorie: string): string {
    const map: Record<string, string> = {
      Sécurité: 'Sécurité',
      Qualité: 'Qualité',
      Habilitation: 'Habilitation',
      Performance: 'Performance',
      Logistique: 'Logistique',
      Production: 'Production',
      RH: 'RH & Environnement',
      Environnement: 'RH & Environnement',
      Outils: 'Production',
    };

    return map[categorie] ?? 'Production';
  }

  rechercherCours(texte: string): void {
    this.recherche = texte.trim();
  }

  ouvrirCours(cours: (typeof this.cours)[number]): void {
    this.selectedCourse = cours;
  }

  fermerDetail(): void {
    this.selectedCourse = null;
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
