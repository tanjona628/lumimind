import { Injectable } from '@angular/core';

import { LeconCours, ModuleCours, leconsTerminales } from '../../creation-cours.models';

export type TypeElement = 'module' | 'lecon';

export interface ElementTitre {
  type: TypeElement;
  code: string;
  titre: string;
}

export interface SelectionLecon {
  moduleCode: string;
  leconCode: string;
}

export interface DepotSource {
  kind: 'modules' | 'lecons';
  parentCode?: string;
}

export interface DepotCible {
  kind: 'modules' | 'lecons';
  parentCode?: string;
}

@Injectable({ providedIn: 'root' })
export class ArborescenceService {
  contientElement(modules: ModuleCours[], code: string): boolean {
    return this.trouverElement(modules, code) !== null;
  }

  copierElement(
    modulesCibles: ModuleCours[],
    modulesSource: ModuleCours[],
    elementCode: string,
    elementType: TypeElement,
    cible: DepotCible,
    index: number,
  ): ModuleCours[] | null {
    const element = this.trouverElement(modulesSource, elementCode);
    if (!element || element.type !== elementType) {
      return null;
    }

    if (cible.kind === 'modules') {
      const module: ModuleCours =
        element.type === 'module'
          ? { ...element.value, lecons: [] }
          : {
              code: element.value.code,
              titre: element.value.titre,
              pagePdf: element.value.pagePdf,
              lecons: [],
            };
      const resultat = [...modulesCibles];
      resultat.splice(Math.max(0, Math.min(index, resultat.length)), 0, module);
      return this.reindexer(resultat);
    }

    if (!cible.parentCode) {
      return null;
    }

    const lecon: LeconCours =
      element.type === 'lecon'
        ? { ...element.value, sousChapitres: [] }
        : {
            code: element.value.code,
            titre: element.value.titre,
            pagePdf: element.value.pagePdf,
            complete: false,
            contenu: '',
            sousChapitres: [],
          };
    return this.insererLecon(modulesCibles, cible.parentCode, lecon, index);
  }

  deplacerElement(
    modules: ModuleCours[],
    elementCode: string,
    source: DepotSource,
    cible: DepotCible,
    previousIndex: number,
    currentIndex: number,
  ): ModuleCours[] | null {
    if (source.kind === cible.kind && source.parentCode === cible.parentCode && previousIndex === currentIndex) {
      return null;
    }

    if (cible.parentCode === elementCode || (cible.parentCode && cible.parentCode.startsWith(`${elementCode}.`))) {
      return null;
    }

    const element = this.trouverElement(modules, elementCode);
    if (!element) {
      return null;
    }

    const modulesSansElement = this.retirerElement(modules, elementCode);
    if (!modulesSansElement) {
      return null;
    }

    const index =
      source.kind === cible.kind && source.parentCode === cible.parentCode && previousIndex < currentIndex
        ? currentIndex - 1
        : currentIndex;

    if (cible.kind === 'modules') {
      const module: ModuleCours =
        element.type === 'module'
          ? element.value
          : {
              code: element.value.code,
              titre: element.value.titre,
              pagePdf: element.value.pagePdf,
              lecons: [element.value],
            };
      const nouveauModule = [...modulesSansElement.modules];
      nouveauModule.splice(Math.max(0, Math.min(index, nouveauModule.length)), 0, module);
      return this.reindexer(nouveauModule);
    }

    if (!cible.parentCode) {
      return null;
    }

    const lecon: LeconCours =
      element.type === 'lecon'
        ? element.value
        : {
            code: element.value.code,
            titre: element.value.titre,
            pagePdf: element.value.pagePdf,
            complete: false,
            contenu: '',
            sousChapitres: element.value.lecons,
          };

    return this.insererLecon(
      modulesSansElement.modules,
      cible.parentCode,
      lecon,
      index,
    );
  }

  ajouterModule(modules: ModuleCours[], ordre: number, typeTitre = 'Cours'): ModuleCours[] {
    return [
      ...modules,
      {
        code: this.formaterCode(ordre),
        titre: `${typeTitre} ${ordre}`,
        lecons: [],
      },
    ];
  }

  ajouterLecon(modules: ModuleCours[], moduleCode: string): ModuleCours[] {
    return modules.map((module) => {
      if (module.code !== moduleCode) {
        return module;
      }

      const ordre = this.prochainOrdre(module.lecons.map((lecon) => lecon.code));
      const lecon: LeconCours = {
        code: `${module.code}.${ordre}`,
        titre: `Chapitre ${ordre}`,
        complete: false,
        contenu: '',
        sousChapitres: [],
      };

      return { ...module, lecons: [...module.lecons, lecon] };
    });
  }

  ajouterSousChapitre(modules: ModuleCours[], parentCode: string): ModuleCours[] {
    const ajouter = (lecons: LeconCours[]): LeconCours[] =>
      lecons.map((lecon) => {
        if (lecon.code === parentCode) {
          const ordre = this.prochainOrdre((lecon.sousChapitres ?? []).map((item) => item.code));
          const sousChapitre: LeconCours = {
            code: `${lecon.code}.${ordre}`,
            titre: `Sous-chapitre ${ordre}`,
            complete: false,
            contenu: '',
            sousChapitres: [],
          };
          return {
            ...lecon,
            contenu: '',
            complete: false,
            sousChapitres: [...(lecon.sousChapitres ?? []), sousChapitre],
          };
        }
        return lecon.sousChapitres?.length
          ? { ...lecon, sousChapitres: ajouter(lecon.sousChapitres) }
          : lecon;
      });

    return modules.map((module) => ({ ...module, lecons: ajouter(module.lecons) }));
  }

  supprimerModule(
    modules: ModuleCours[],
    moduleCode: string,
    selectionCode: string,
  ): ModuleCours[] {
    return modules.filter((module) => module.code !== moduleCode);
  }

  supprimerLecon(
    modules: ModuleCours[],
    moduleCode: string,
    leconCode: string,
    selectionCode: string,
  ): { modules: ModuleCours[]; selectionCode: string } {
    const modulesModifies = modules.map((module) => {
      if (module.code !== moduleCode) {
        return module;
      }

      const supprimer = (lecons: LeconCours[]): LeconCours[] =>
        lecons
          .filter((lecon) => lecon.code !== leconCode)
          .map((lecon) => ({
            ...lecon,
            sousChapitres: lecon.sousChapitres
              ? supprimer(lecon.sousChapitres)
              : undefined,
          }));
      const lecons = supprimer(module.lecons);
      return { ...module, lecons };
    });

    const nouvelleSelection =
      selectionCode === leconCode || selectionCode.startsWith(`${leconCode}.`)
        ? this.premiereLecon(modulesModifies, moduleCode)
        : selectionCode;

    return { modules: modulesModifies, selectionCode: nouvelleSelection };
  }

  mettreAJourTitre(modules: ModuleCours[], element: ElementTitre): ModuleCours[] {
    const mettreAJourLecons = (lecons: LeconCours[]): LeconCours[] =>
      lecons.map((lecon) => ({
        ...lecon,
        titre:
          element.type === 'lecon' && lecon.code === element.code ? element.titre : lecon.titre,
        sousChapitres: lecon.sousChapitres
          ? mettreAJourLecons(lecon.sousChapitres)
          : undefined,
      }));

    return modules.map((module) => {
      if (element.type === 'module' && module.code === element.code) {
        return { ...module, titre: element.titre };
      }

      if (element.type === 'lecon') {
        return { ...module, lecons: mettreAJourLecons(module.lecons) };
      }

      return module;
    });
  }

  premiereLecon(modules: ModuleCours[], moduleCode?: string): string {
    const lecons = moduleCode
      ? modules.find((module) => module.code === moduleCode)?.lecons
      : modules.flatMap((module) => module.lecons);

    return lecons?.length ? leconsTerminales(lecons)[0]?.code ?? '' : '';
  }

  aplatirLecons(lecons: LeconCours[]): LeconCours[] {
    return lecons.flatMap((lecon) => [lecon, ...this.aplatirLecons(lecon.sousChapitres ?? [])]);
  }

  private trouverElement(
    modules: ModuleCours[],
    code: string,
  ): { type: 'module'; value: ModuleCours } | { type: 'lecon'; value: LeconCours } | null {
    const module = modules.find((item) => item.code === code);
    if (module) {
      return { type: 'module', value: module };
    }

    const trouverDansLecons = (lecons: LeconCours[]): LeconCours | null => {
      for (const lecon of lecons) {
        if (lecon.code === code) {
          return lecon;
        }
        const resultat = trouverDansLecons(lecon.sousChapitres ?? []);
        if (resultat) {
          return resultat;
        }
      }
      return null;
    };

    for (const item of modules) {
      const lecon = trouverDansLecons(item.lecons);
      if (lecon) {
        return { type: 'lecon', value: lecon };
      }
    }
    return null;
  }

  private retirerElement(
    modules: ModuleCours[],
    code: string,
  ): { modules: ModuleCours[] } | null {
    if (modules.some((module) => module.code === code)) {
      return { modules: modules.filter((module) => module.code !== code) };
    }

    let trouve = false;
    const retirerDansLecons = (lecons: LeconCours[]): LeconCours[] =>
      lecons
        .filter((lecon) => {
          if (lecon.code === code) {
            trouve = true;
            return false;
          }
          return true;
        })
        .map((lecon) => ({
          ...lecon,
          sousChapitres: lecon.sousChapitres
            ? retirerDansLecons(lecon.sousChapitres)
            : undefined,
        }));

    const modulesModifies = modules.map((module) => ({
      ...module,
      lecons: retirerDansLecons(module.lecons),
    }));
    return trouve ? { modules: modulesModifies } : null;
  }

  private insererLecon(
    modules: ModuleCours[],
    parentCode: string,
    lecon: LeconCours,
    index: number,
  ): ModuleCours[] | null {
    let insere = false;
    const resultat = modules.map((module) => {
      if (module.code === parentCode) {
        const lecons = [...module.lecons];
        lecons.splice(Math.max(0, Math.min(index, lecons.length)), 0, lecon);
        insere = true;
        return { ...module, lecons };
      }

      const insererDansLecons = (lecons: LeconCours[]): LeconCours[] =>
        lecons.map((item) => {
          if (item.code === parentCode) {
            const enfants = [...(item.sousChapitres ?? [])];
            enfants.splice(Math.max(0, Math.min(index, enfants.length)), 0, lecon);
            insere = true;
            return { ...item, sousChapitres: enfants };
          }
          return {
            ...item,
            sousChapitres: item.sousChapitres
              ? insererDansLecons(item.sousChapitres)
              : undefined,
          };
        });

      return { ...module, lecons: insererDansLecons(module.lecons) };
    });

    return insere ? this.reindexer(resultat) : null;
  }

  private reindexer(modules: ModuleCours[]): ModuleCours[] {
    const reindexerLecons = (lecons: LeconCours[], parentCode: string): LeconCours[] =>
      lecons.map((lecon, index) => {
        const code = `${parentCode}.${index + 1}`;
        return {
          ...lecon,
          code,
          sousChapitres: reindexerLecons(lecon.sousChapitres ?? [], code),
        };
      });

    return modules.map((module, index) => {
      const code = this.formaterCode(index + 1);
      return {
        ...module,
        code,
        lecons: reindexerLecons(module.lecons, code),
      };
    });
  }

  private formaterCode(ordre: number): string {
    return String(ordre).padStart(2, '0');
  }

  private prochainOrdre(codes: string[]): number {
    return Math.max(0, ...codes.map((code) => Number(code.split('.').pop()) || 0)) + 1;
  }
}
