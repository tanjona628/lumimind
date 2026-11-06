import { Injectable } from '@angular/core';
import { LeconCours, ModuleCours } from '../../../creation-cours.models';

interface NoeudPlagePdf {
  code: string;
  titre: string;
  pageDebut?: number;
  pageFin?: number;
  enfants: NoeudPlagePdf[];
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfPageRangeService {
  figerPlagesSource(modules: ModuleCours[], nombrePages: number): ModuleCours[] {
    if (nombrePages < 1) return modules;

    const premierePageLecon = (lecon: LeconCours): number | undefined =>
      lecon.pagePdf ?? lecon.sousChapitres
        ?.map(premierePageLecon)
        .find((page): page is number => page !== undefined);
    const premierePageModule = (module: ModuleCours): number | undefined =>
      module.pagePdf ?? module.lecons
        .map(premierePageLecon)
        .find((page): page is number => page !== undefined);
    const figerLecons = (
      lecons: LeconCours[],
      finParent: number,
    ): LeconCours[] => lecons.map((lecon, index) => {
      const pageDebut = premierePageLecon(lecon);
      const pageSuivante = lecons
        .slice(index + 1)
        .map(premierePageLecon)
        .find((page): page is number => page !== undefined && (pageDebut === undefined || page > pageDebut));
      let pageFin = Math.min(pageSuivante === undefined ? finParent : pageSuivante - 1, finParent);
      if (pageSuivante === undefined && pageDebut !== undefined &&
        lecon.pagePdfFin !== undefined && lecon.pagePdfFin >= pageDebut) {
        pageFin = Math.min(pageFin, lecon.pagePdfFin);
      }
      return {
        ...lecon,
        ...(pageDebut !== undefined && pageFin >= pageDebut
          ? { pagePdf: pageDebut, pagePdfFin: pageFin }
          : { pagePdf: undefined, pagePdfFin: undefined }),
        sousChapitres: figerLecons(lecon.sousChapitres ?? [], pageFin),
      };
    });

    return modules.map((module, index) => {
      const pageDebut = premierePageModule(module);
      const pageSuivante = modules
        .slice(index + 1)
        .map(premierePageModule)
        .find((page): page is number => page !== undefined && (pageDebut === undefined || page > pageDebut));
      let pageFin = Math.min(
        pageSuivante === undefined ? nombrePages : pageSuivante - 1,
        nombrePages,
      );
      if (pageSuivante === undefined && pageDebut !== undefined &&
        module.pagePdfFin !== undefined && module.pagePdfFin >= pageDebut) {
        pageFin = Math.min(pageFin, module.pagePdfFin);
      }
      return {
        ...module,
        ...(pageDebut !== undefined && pageFin >= pageDebut
          ? { pagePdf: pageDebut, pagePdfFin: pageFin }
          : { pagePdf: undefined, pagePdfFin: undefined }),
        lecons: figerLecons(module.lecons, pageFin),
      };
    });
  }

  plagePourCible(
    modules: ModuleCours[],
    code: string,
    nombrePages: number,
    modulesTableDesMatieres: ModuleCours[] = modules,
  ): { pageDebut: number; pageFin: number } | null {
    const dernierePageDescendante = (noeuds: NoeudPlagePdf[]): number | undefined => {
      const pages = noeuds.flatMap((noeud) => [
        ...(noeud.pageDebut === undefined ? [] : [noeud.pageDebut]),
        ...noeud.enfants
          .map((enfant) => dernierePageDescendante([enfant]))
          .filter((page): page is number => page !== undefined),
      ]);
      return pages.length ? Math.max(...pages) : undefined;
    };
    const pageFinCoherente = (
      pageDebut: number | undefined,
      pageFin: number | undefined,
      enfants: NoeudPlagePdf[],
    ): number | undefined => {
      const dernierePageEnfant = dernierePageDescendante(enfants);
      if (
        pageFin !== undefined &&
        ((pageDebut !== undefined && pageFin < pageDebut) ||
          (dernierePageEnfant !== undefined && pageFin < dernierePageEnfant))
      ) {
        return undefined;
      }
      return pageFin;
    };
    const trouverNoeud = (
      noeuds: NoeudPlagePdf[],
      codeNoeud: string,
    ): NoeudPlagePdf | undefined => {
      for (const noeud of noeuds) {
        if (noeud.code === codeNoeud) return noeud;
        const enfant = trouverNoeud(noeud.enfants, codeNoeud);
        if (enfant) return enfant;
      }
      return undefined;
    };
    const creerLecon = (lecon: LeconCours): NoeudPlagePdf => {
      const enfants = (lecon.sousChapitres ?? []).map(creerLecon);
      return {
        code: lecon.code,
        titre: lecon.titre,
        pageDebut: lecon.pagePdf,
        pageFin: pageFinCoherente(lecon.pagePdf, lecon.pagePdfFin, enfants),
        enfants,
      };
    };
    const creerModule = (module: ModuleCours): NoeudPlagePdf => {
      const enfants = module.lecons.map(creerLecon);
      return {
        code: module.code,
        titre: module.titre,
        pageDebut: module.pagePdf,
        pageFin: pageFinCoherente(module.pagePdf, module.pagePdfFin, enfants),
        enfants,
      };
    };
    const racines: NoeudPlagePdf[] = modules.map(creerModule);
    const racinesTableDesMatieres: NoeudPlagePdf[] = modulesTableDesMatieres.map(creerModule);
    const noeudCible = trouverNoeud(racines, code);
    if (!noeudCible) return null;

    const normaliserTitre = (titre: string): string =>
      titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr');
    const correspondanceToc = (noeuds: NoeudPlagePdf[]): NoeudPlagePdf | undefined => {
      for (const noeud of noeuds) {
        if (
          (noeudCible.pageDebut === undefined || noeud.pageDebut === noeudCible.pageDebut) &&
          normaliserTitre(noeud.titre) === normaliserTitre(noeudCible.titre)
        ) return noeud;
        const enfant = correspondanceToc(noeud.enfants);
        if (enfant) return enfant;
      }
      return undefined;
    };
    const noeudTableDesMatieres = correspondanceToc(racinesTableDesMatieres);
    const racinesCalcul = noeudTableDesMatieres ? racinesTableDesMatieres : racines;
    const codeCalcul = noeudTableDesMatieres?.code ?? code;

    const premierePage = (noeud: NoeudPlagePdf): number | undefined =>
      noeud.pageDebut ?? noeud.enfants
        .map(premierePage)
        .find((page): page is number => page !== undefined);
    const trouver = (
      noeuds: NoeudPlagePdf[],
      pageFinParent?: number,
    ): { pageDebut: number; pageFin: number } | null => {
      for (let index = 0; index < noeuds.length; index++) {
        const noeud = noeuds[index];
        const pageDebut = premierePage(noeud);
        const pagesSuivantes = noeuds
          .slice(index + 1)
          .map(premierePage)
          .filter((page): page is number => page !== undefined && (pageDebut === undefined || page > pageDebut));
        const prochainePage = pagesSuivantes.length ? Math.min(...pagesSuivantes) : undefined;
        const finFreres = prochainePage === undefined ? undefined : prochainePage - 1;
        const limitesStructurelles = [finFreres, pageFinParent]
          .filter((page): page is number => page !== undefined);
        const limiteNoeud = limitesStructurelles.length
          ? Math.min(...limitesStructurelles)
          : noeud.pageFin;
        const pageFin = Math.min(
          limiteNoeud ?? pageDebut ?? nombrePages,
          nombrePages,
        );
        if (noeud.code === codeCalcul) {
          if (pageDebut === undefined || pageFin < pageDebut) return null;
          return { pageDebut, pageFin };
        }
        const plageEnfant = trouver(noeud.enfants, limiteNoeud);
        if (plageEnfant) return plageEnfant;
      }
      return null;
    };

    return nombrePages > 0 ? trouver(racinesCalcul) : null;
  }

}
