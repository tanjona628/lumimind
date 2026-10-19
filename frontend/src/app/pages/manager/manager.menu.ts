export interface MenuManager {
  label: string;
  icon: string;
  children?: string[];
}

/**
 * Sections de l'espace manager.
 */
export const MENUS_MANAGER: MenuManager[] = [
  {
    label: 'Contenus',
    icon: '✦',
    children: ['Cours & Formations', 'Sondages', 'Banque de Quiz'],
  },
];
