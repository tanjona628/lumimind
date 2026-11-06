import { Injectable } from '@angular/core';
import { ModuleCours, RognagePdfValide } from '../../../creation-cours.models';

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

  retirerRognageDesModules(
    modules: ModuleCours[],
    rognage: RognagePdfValide,
  ): ModuleCours[] {
    const retirerDesLecons = (lecons: ModuleCours['lecons']): ModuleCours['lecons'] =>
      lecons.map((lecon) => {
        if (lecon.code !== rognage.cibleCode) {
          return {
            ...lecon,
            sousChapitres: retirerDesLecons(lecon.sousChapitres ?? []),
          };
        }

        const contenu = this.retirerContenuRognage(lecon.contenu, rognage.id);
        return {
          ...lecon,
          contenu,
          ...(lecon.contenu.includes(`data-rognage-id="${rognage.id}"`) && !contenu.trim()
            ? { complete: false }
            : {}),
          sousChapitres: retirerDesLecons(lecon.sousChapitres ?? []),
        };
      });

    return modules.map((module) => ({
      ...module,
      ...(module.code === rognage.cibleCode
        ? { contenu: this.retirerContenuRognage(module.contenu, rognage.id) }
        : {}),
      lecons: retirerDesLecons(module.lecons),
    }));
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
    const extraits = [...rognages]
      .sort((premier, second) => (premier.ordre ?? 0) - (second.ordre ?? 0))
      .map((rognage) => {
        const html = rognage.contenuHtml?.trim();
        if (!html) return '';
        const entetePage = rognage.type === 'page'
          ? `<p><strong>Page ${rognage.page}</strong></p>`
          : '';
        return `<div data-rognage-id="${this.echapperAttribut(rognage.id)}">${entetePage}${html}</div>`;
      })
      .filter((html): html is string => Boolean(html));
    return [contenu?.trim(), ...extraits].filter(Boolean).join('\n');
  }

  private retirerContenuRognage(contenu: string | undefined, rognageId: string): string {
    if (!contenu?.includes('data-rognage-id=')) return contenu ?? '';
    const documentHtml = new DOMParser().parseFromString(contenu, 'text/html');
    for (const element of documentHtml.querySelectorAll('[data-rognage-id]')) {
      if (element.getAttribute('data-rognage-id') === rognageId) element.remove();
    }
    return documentHtml.body.innerHTML;
  }

  private echapperAttribut(valeur: string): string {
    return valeur
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
