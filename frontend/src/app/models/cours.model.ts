export interface Cours {
  id: string;
  titre: string;
  description: string;
  statut: StatutCours;
}
export type StatutCours = 'brouillon' | 'valide-n1' | 'evalue' | 'valide-n2' | 'planifie' | 'publie';

