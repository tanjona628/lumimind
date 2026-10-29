import { Injectable } from '@angular/core';
import { ModuleCours, RognagePdfValide } from '../creation-cours.models';

@Injectable({ providedIn: 'root' })
export class CreationCoursRognageService {
  ajouterRognagesAuxModules(
    modules: ModuleCours[],
    rognages: RognagePdfValide[],
  ): ModuleCours[] {
    return modules.map((module) => {
      const rognagesModule = rognages.filter((rognage) => rognage.cibleCode === module.code);
      const rognagesLecons = rognages.filter((rognage) =>
        rognage.cibleCode !== module.code &&
        this.trouverModulePourElement(modules, rognage.cibleCode)?.code === module.code,
      );

      return {
        ...module,
        contenu: this.ajouterContenuExtraits(module.contenu, rognagesModule),
        lecons: this.ajouterRognagesAuxLecons(module.lecons, rognagesLecons),
      };
    });
  }

  trouverModulePourElement(modules: ModuleCours[], codeElement: string): ModuleCours | undefined {
    return [...modules]
      .sort((premier, second) => second.code.length - premier.code.length)
      .find((module) => codeElement === module.code || codeElement.startsWith(`${module.code}.`));
  }

  private ajouterRognagesAuxLecons(
    lecons: ModuleCours['lecons'],
    rognages: RognagePdfValide[],
  ): ModuleCours['lecons'] {
    return lecons.map((lecon) => {
      const rognagesLecon = rognages.filter((rognage) => rognage.cibleCode === lecon.code);
      const rognagesDescendants = rognages.filter((rognage) =>
        rognage.cibleCode !== lecon.code && rognage.cibleCode.startsWith(`${lecon.code}.`),
      );
      return {
        ...lecon,
        contenu: this.ajouterContenuExtraits(lecon.contenu, rognagesLecon),
        sousChapitres: this.ajouterRognagesAuxLecons(lecon.sousChapitres ?? [], rognagesDescendants),
      };
    });
  }

  private ajouterContenuExtraits(contenu: string | undefined, rognages: RognagePdfValide[]): string {
    const extraits = rognages
      .map((rognage) => rognage.contenuHtml?.trim())
      .filter((html): html is string => Boolean(html))
    return [contenu?.trim(), ...extraits].filter(Boolean).join('\n');
  }
}
