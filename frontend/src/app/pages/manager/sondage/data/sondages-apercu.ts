export type StatutSondage = 'Actif' | 'Brouillon' | 'Archivé';

export interface SondageApercu {
  id: string;
  titre: string;
  categorie: string;
  statut: StatutSondage;
  questions: number;
  participants: number;
  tauxReponse: number;
  dernierMiseAJour: string;
  accent: string;
}

const CLASSES_STATUT: Record<StatutSondage, string> = {
  Actif: 'bg-[#DFF7E5] text-[#1E1E1E]',
  Brouillon: 'bg-[#FFF1D6] text-[#6E4B00]',
  Archivé: 'bg-[#EEF3EF] text-[#3E4D47]',
};

export function classeStatut(statut: StatutSondage): string {
  return CLASSES_STATUT[statut];
}

export const SONDAGES_APERCU: SondageApercu[] = [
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
