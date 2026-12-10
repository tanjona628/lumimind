import { Cours, StatutCours } from '../../../../models/cours.model';

export interface ModuleApercu {
  key?: string;
  titre: string;
  duree: string;
  items: string[];
  document?: string;
  documentId?: string;
  documentFormat?: 'pdf' | 'docx' | 'pptx' | 'xlsx';
  ordre?: number;
  pageDebut?: number;
  pageFin?: number;
}

export interface DocumentApercu {
  key: string;
  id?: string;
  nom: string;
  format: 'pdf' | 'docx' | 'pptx' | 'xlsx';
  legacy: boolean;
  nombrePages?: number;
  nombreElements?: number;
}

/** Cours enrichi des données d'affichage du catalogue (mock en attente de l'API). */
export type CoursApercu = Cours & {
  image: string;
  categorie: string;
  duree: string;
  objectifs?: string[];
  modules?: ModuleApercu[];
  progress?: number;
};

export const FILTRES_COURS = [
  'Tous',
  'Sécurité',
  'Qualité',
  'Habilitation',
  'Performance',
  'Logistique',
  'Production',
  'RH & Environnement',
];

export const LIBELLES_STATUT: Record<StatutCours, string> = {
  brouillon: 'Brouillon',
  'valide-n1': 'Validation N1',
  evalue: 'Évaluation',
  'valide-n2': 'Validation N2',
  planifie: 'Planifié',
  publie: 'Publié',
};

export const COURS_APERCU: CoursApercu[] = [
  {
    id: 'sec-02',
    titre: 'Habilitation Sécurité Machine',
    description: 'Les bons réflexes pour intervenir sur une machine en toute sécurité.',
    statut: 'publie',
    categorie: 'Sécurité',
    duree: '2 modules · 3 h 20',
    progress: 72,
    objectifs: [
      'Identifier les risques de machine',
      'Appliquer les consignes de sécurité',
      'Réaliser un arrêt de machine conforme',
    ],
    modules: [
      {
        titre: 'Risques et prévention',
        duree: '40 min',
        items: [
          'Analyse des zones de danger',
          'Vérification des dispositifs de protection',
          'Règles de signalisation',
        ],
      },
      {
        titre: 'Procédure d’intervention',
        duree: '1 h 20',
        items: ['Arrêt sécurisé', "Vérification de l’énergie", 'Retour en service'],
      },
    ],
    image: '/assets/images/Habilitation%20S%C3%A9curit%C3%A9%20Machine.avif',
  },
  {
    id: 'qual-01',
    titre: 'Procédure Contrôle Produit Fini',
    description: 'Maîtrisez les contrôles qualité et les points de conformité avant expédition.',
    statut: 'publie',
    categorie: 'Qualité',
    duree: '1 module · 1 h 45',
    progress: 58,
    objectifs: [
      'Contrôler les points de conformité',
      'Valider les écarts de production',
      'Documenter les conclusions',
    ],
    modules: [
      {
        titre: 'Points de contrôle',
        duree: '40 min',
        items: ['Dimensions et tolérances', 'État visuel', 'Traçabilité'],
      },
      {
        titre: 'Écarts et reporting',
        duree: '1 h 05',
        items: ['Analyse d’écart', 'Rédaction du rapport', 'Décision de conformité'],
      },
    ],
    image: '/assets/images/Proc%C3%A9dure%20Contr%C3%B4le%20Produit%20Fini.avif',
  },
  {
    id: 'elec-03',
    titre: 'Habilitation Électrique B1V',
    description: 'Comprendre les risques électriques et adopter les procédures d’intervention.',
    statut: 'brouillon',
    categorie: 'Habilitation',
    duree: '3 modules · 4 h 10',
    progress: 33,
    objectifs: [
      'Identifier les tensions et risques',
      'Sécuriser la zone de travail',
      'Suivre la procédure de consignation',
    ],
    modules: [
      {
        titre: 'Risque électrique',
        duree: '50 min',
        items: ['Tensions et courant', 'Périmètre de sécurité', 'Équipements de protection'],
      },
      {
        titre: 'Consignation',
        duree: '1 h 10',
        items: ['Isolement', 'Etiquetage', 'Vérification de l’absence de tension'],
      },
      {
        titre: 'Retour en service',
        duree: '1 h 30',
        items: ['Remise en tension', 'Contrôle final', 'Clôture de la procédure'],
      },
    ],
    image: '/assets/images/Habilitation%20%C3%89lectrique%20B1V.avif',
  },
  {
    id: 'lean-04',
    titre: 'Fondamentaux de l’amélioration continue',
    description: 'Identifier les irritants du quotidien et construire des actions durables.',
    statut: 'valide-n1',
    categorie: 'Performance',
    duree: '2 modules · 2 h 30',
    progress: 46,
    objectifs: [
      'Repérer les points de friction',
      'Prioriser les actions de correction',
      'Mesurer l’impact sur les performances',
    ],
    modules: [
      {
        titre: 'Diagnostic',
        duree: '40 min',
        items: ['Cartographie des irritants', 'Analyse des causes', 'Choix des priorités'],
      },
      {
        titre: 'Action et suivi',
        duree: '1 h 10',
        items: ['Mise en place d’actions', 'Suivi des indicateurs', 'Validation des gains'],
      },
    ],
    image: '/assets/images/Fondamentaux%20de%20l%E2%80%99am%C3%A9lioration%20continue.avif',
  },
  {
    id: 'log-05',
    titre: 'Gestion des stocks et traçabilité',
    description: 'Suivre les mouvements de stock et garantir la traçabilité des matières et produits.',
    statut: 'planifie',
    categorie: 'Logistique',
    duree: '2 modules · 2 h 05',
    progress: 22,
    objectifs: [
      'Suivre les mouvements de stock',
      'Valider la traçabilité',
      'Rendre compte des écarts',
    ],
    modules: [
      {
        titre: 'Mouvements et réception',
        duree: '45 min',
        items: ['Réception', 'Répartition', 'Contrôle des quantités'],
      },
      {
        titre: 'Traçabilité',
        duree: '1 h 20',
        items: ['Historique', 'Lot et date', 'Relance des écarts'],
      },
    ],
    image: '/assets/images/Gestion%20des%20stocks%20et%20tra%C3%A7abilit%C3%A9.avif',
  },
];
