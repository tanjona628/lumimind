export interface MenuManager {
  label: string;
  icon: string;
  children?: string[];
}

/**
 * Sections de l'espace manager.
 *
 * Les groupes Validations (N1/N2), Sessions & Diffusion et Suivi & Rapports sont
 * previsto mais non encore branchés : ils restent masqués tant que les écrans
 * correspondants n'existent pas.
 */
export const MENUS_MANAGER: MenuManager[] = [
  { label: 'Banque Documentaire', icon: '▤' },
  {
    label: 'Contenus',
    icon: '✦',
    children: ['Cours & Formations', 'Sondages', 'Banque de Quiz'],
  },
  // {
  //   label: 'Validations (N1 / N2)',
  //   icon: '✓',
  //   children: ['En attente N1 (Contenu)', 'En attente N2 (Quiz)'],
  // },
  // {
  //   label: 'Sessions & Diffusion',
  //   icon: '◷',
  //   children: ['Planification & Publications', 'Inscriptions & Ciblage'],
  // },
  // {
  //   label: 'Suivi & Rapports',
  //   icon: '▥',
  //   children: ['Résultats des cours', 'Réponses aux sondages'],
  // },
];
