import { Injectable } from '@angular/core';
import { LeconCours, ModuleCours } from '../creation-cours.models';

interface NoeudPlagePdf {
  code: string;
  titre: string;
  pageDebut?: number;
  pageFin?: number;
  enfants: NoeudPlagePdf[];
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfPageRangeService {
  plagePourCible(
    modules: ModuleCours[],
    code: string,
    nombrePages: number,
    modulesTableDesMatieres: ModuleCours[] = modules,
  ): { pageDebut: number; pageFin: number } | null {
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
    const creerLecon = (lecon: LeconCours): NoeudPlagePdf => ({
      code: lecon.code,
      titre: lecon.titre,
      pageDebut: lecon.pagePdf,
      pageFin: lecon.pagePdfFin,
      enfants: (lecon.sousChapitres ?? []).map(creerLecon),
    });
    const racines: NoeudPlagePdf[] = modules.map((module) => ({
      code: module.code,
      titre: module.titre,
      pageDebut: module.pagePdf,
      pageFin: module.pagePdfFin,
      enfants: module.lecons.map(creerLecon),
    }));
    const racinesTableDesMatieres: NoeudPlagePdf[] = modulesTableDesMatieres.map((module) => ({
      code: module.code,
      titre: module.titre,
      pageDebut: module.pagePdf,
      pageFin: module.pagePdfFin,
      enfants: module.lecons.map(creerLecon),
    }));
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
    if (noeudTableDesMatieres && noeudCible.pageFin !== undefined) {
      noeudTableDesMatieres.pageFin = noeudCible.pageFin;
    }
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
        const limiteNoeud = [
          noeud.pageFin,
          finFreres,
          pageFinParent,
        ].filter((page): page is number => page !== undefined)
          .reduce<number | undefined>((limite, page) =>
            limite === undefined ? page : Math.min(limite, page), undefined);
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
