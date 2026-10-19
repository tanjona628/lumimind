export interface LeconCours {
  id?: string;
  code: string;
  titre: string;
  complete: boolean;
  contenu: string;
  pagePdf?: number;
  sousChapitres?: LeconCours[];
}

export interface ModuleCours {
  id?: string;
  code: string;
  titre: string;
  pagePdf?: number;
  lecons: LeconCours[];
}
