export type Role = 'manager' | 'apprenant';

export interface Utilisateur {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  role: Role;
}

