export const FILTRES_CONTENU = [
  'Tous',
  'Sécurité',
  'Qualité',
  'Habilitation',
  'Performance',
  'Logistique',
  'Production',
  'RH & Environnement',
];

/**
 * Les catalogues de cours, quiz et sondages classent leurs catégories dans un
 * même jeu de filtres, mais avec un vocabulaire différent selon la source.
 */
const BRANCHES: Record<string, string> = {
  // Cours
  Habilitation: 'Habilitation',
  Performance: 'Performance',
  Logistique: 'Logistique',
  Outils: 'Production',

  // Quiz
  Compétences: 'Habilitation',
  Onboarding: 'Habilitation',
  Maintenance: 'Production',
  Digital: 'Production',
  Pilotage: 'Production',

  // Sondages
  Formation: 'Habilitation',
  Production: 'Production',
  RH: 'RH & Environnement',
};

/** Catégories qui se mappent sur elles-mêmes. */
const IDENTITES = new Set([
  'Sécurité',
  'Qualité',
  'Environnement',
]);

export function branche(categorie: string): string {
  return BRANCHES[categorie] ?? (IDENTITES.has(categorie) ? categorie : 'Production');
}

/** Tous les contenus classables partagent au minimum une catégorie. */
export interface ContenuFiltrable {
  categorie: string;
}

export function filtrerParBranche<T extends ContenuFiltrable>(
  items: T[],
  filtreActif: string,
  recherche: string,
  texteRecherche: (item: T) => string,
): T[] {
  const terme = recherche.trim().toLowerCase();

  return items.filter((item) => {
    const dansLaBranche = filtreActif === 'Tous' || branche(item.categorie) === filtreActif;
    const correspond = !terme || texteRecherche(item).toLowerCase().includes(terme);
    return dansLaBranche && correspond;
  });
}
