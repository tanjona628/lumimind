export interface LeconCours {
  code: string;
  titre: string;
  complete: boolean;
  contenu: string;
}

export interface ModuleCours {
  code: string;
  titre: string;
  lecons: LeconCours[];
}
