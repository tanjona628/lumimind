import { Injectable } from '@angular/core';
import {
  ModuleCours,
  RognagePdfValide,
  TexteExtraitPdf,
} from '../creation-cours.models';
import { CreationCoursRognageService } from './creation-cours-rognage.service';

export interface ResultatRognagesPdf {
  modules: ModuleCours[];
  selectionCode?: string;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfWorkflowService {
  constructor(private readonly rognage: CreationCoursRognageService) {}

  finaliserRognages(
    modules: ModuleCours[],
    rognages: RognagePdfValide[],
  ): ResultatRognagesPdf {
    const modulesAvecRognages = this.rognage.ajouterRognagesAuxModules(modules, rognages);
    const premiereCible = rognages.find((rognage) =>
      this.contientElement(modulesAvecRognages, rognage.cibleCode),
    )?.cibleCode;

    return {
      modules: modulesAvecRognages,
      ...(premiereCible ? { selectionCode: premiereCible } : {}),
    };
  }

  ajouterTexteExtrait(modules: ModuleCours[], extrait: TexteExtraitPdf): ModuleCours[] {
    if (!extrait.pages.length) {
      throw new Error('Aucun texte exploitable à ajouter à la structure validée.');
    }

    let cibleTrouvee = false;
    const ajouterTexte = (contenu: string | undefined): string => {
      const existant = contenu?.trim() ?? '';
      const fragmentsExistants = new Set<string>();
      for (const bloc of this.extraireBlocsHtml(existant)) {
        this.ajouterClesContenu(bloc, fragmentsExistants);
      }
      const fragmentsAjoutes = new Set<string>();
      const nouvellesPages = extrait.pages.flatMap(({ html }) =>
        this.filtrerBlocsDejaPresents(html.trim(), fragmentsExistants, fragmentsAjoutes),
      );
      return [existant, ...nouvellesPages].filter(Boolean).join('\n');
    };
    const ajouterAuxLecons = (lecons: ModuleCours['lecons']): ModuleCours['lecons'] =>
      lecons.map((lecon) => {
        const cible = lecon.code === extrait.cibleCode;
        if (cible) cibleTrouvee = true;
        return {
          ...lecon,
          ...(cible ? { contenu: ajouterTexte(lecon.contenu), complete: true } : {}),
          sousChapitres: ajouterAuxLecons(lecon.sousChapitres ?? []),
        };
      });

    const resultats = modules.map((module) => {
      const cible = module.code === extrait.cibleCode;
      if (cible) cibleTrouvee = true;
      return {
        ...module,
        ...(cible ? { contenu: ajouterTexte(module.contenu) } : {}),
        lecons: ajouterAuxLecons(module.lecons),
      };
    });
    if (!cibleTrouvee) throw new Error('La cible sélectionnée est introuvable dans la structure validée.');
    return resultats;
  }

  private filtrerBlocsDejaPresents(
    html: string,
    clesExistantes: Set<string>,
    clesAjoutees: Set<string>,
  ): string[] {
    return this.extraireBlocsHtml(html).flatMap((bloc) => {
      const liste = bloc.match(/^(<(ul|ol)\b[^>]*>)([\s\S]*)(<\/\2>)$/i);
      if (liste) {
        const items = [...liste[3].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
          .map((correspondance) => correspondance[0])
          .filter((item) => {
            const cle = this.cleContenu(item);
            if (!cle || clesExistantes.has(cle) || clesAjoutees.has(cle)) return false;
            clesAjoutees.add(cle);
            return true;
          });
        return items.length ? [`${liste[1]}${items.join('')}${liste[4]}`] : [];
      }

      const cle = this.cleContenu(bloc);
      if (!cle || clesExistantes.has(cle) || clesAjoutees.has(cle)) return [];
      clesAjoutees.add(cle);
      return [bloc];
    });
  }

  private extraireBlocsHtml(html: string): string[] {
    return html.match(/<(h[1-6]|p|ul|ol|table)\b[^>]*>[\s\S]*?<\/\1>/gi)
      ?? (html ? [html] : []);
  }

  private ajouterClesContenu(bloc: string, cles: Set<string>): void {
    const cleBloc = this.cleContenu(bloc);
    if (cleBloc) cles.add(cleBloc);
    for (const cellule of bloc.matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)) {
      const cleCellule = this.cleContenu(cellule[0]);
      if (cleCellule) cles.add(cleCellule);
    }
    for (const item of bloc.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gi)) {
      const cleItem = this.cleContenu(item[0]);
      if (cleItem) cles.add(cleItem);
    }
  }

  private cleContenu(html: string): string {
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('fr');
  }

  private contientElement(modules: ModuleCours[], code: string): boolean {
    const contientLecon = (lecons: ModuleCours['lecons']): boolean =>
      lecons.some((lecon) => lecon.code === code || contientLecon(lecon.sousChapitres ?? []));
    return modules.some((module) => module.code === code || contientLecon(module.lecons));
  }
}
