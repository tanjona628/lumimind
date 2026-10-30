export interface LeconCours {
  id?: string;
  code: string;
  titre: string;
  complete: boolean;
  contenu: string;
  pagePdf?: number;
  pagePdfFin?: number;
  sousChapitres?: LeconCours[];
}

export interface ModuleCours {
  id?: string;
  code: string;
  titre: string;
  pagePdf?: number;
  pagePdfFin?: number;
  contenu?: string;
  lecons: LeconCours[];
}

export function leconsTerminales(lecons: LeconCours[]): LeconCours[] {
  return lecons.flatMap((lecon) =>
    lecon.sousChapitres?.length
      ? leconsTerminales(lecon.sousChapitres)
      : [lecon],
  );
}

export function structureContientModuleEtChapitre(modules: ModuleCours[]): boolean {
  return modules.length > 0 && modules.some((module) => module.lecons.length > 0);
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

export interface RognagePdfValide {
  id: string;
  cibleCode: string;
  cibleTitre: string;
  page: number;
  zone: { x: number; y: number; largeur: number; hauteur: number };
  apercu: string;
  contenuHtml?: string;
  integre?: boolean;
}

export interface TexteExtraitPdf {
  cibleCode: string;
  pageDebut: number;
  pageFin: number;
  pages: { numero: number; html: string }[];
}
