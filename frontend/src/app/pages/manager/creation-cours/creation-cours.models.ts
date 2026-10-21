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
  contenu?: string;
  lecons: LeconCours[];
}

export interface ApercuPageModule {
  numeroPage: number;
  image: string;
}

export interface ApercuPagesModule {
  code: string;
  titre: string;
  pageDebut: number;
  pageFin: number;
  pages: ApercuPageModule[];
}
