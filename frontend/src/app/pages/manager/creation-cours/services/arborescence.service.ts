import { Injectable } from '@angular/core';

import { LeconCours, ModuleCours } from '../creation-cours.models';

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

@Injectable({ providedIn: 'root' })
export class ArborescenceService {
  ajouterModule(modules: ModuleCours[], ordre: number): ModuleCours[] {
    return [
      ...modules,
      {
        code: this.formaterCode(ordre),
        titre: `Module ${ordre}`,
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
        titre: `Leçon ${ordre}`,
        complete: false,
        contenu: '',
      };

      return { ...module, lecons: [...module.lecons, lecon] };
    });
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

      const lecons = module.lecons.filter((lecon) => lecon.code !== leconCode);
      return { ...module, lecons };
    });

    const nouvelleSelection =
      selectionCode === leconCode
        ? this.premiereLecon(modulesModifies, moduleCode)
        : selectionCode;

    return { modules: modulesModifies, selectionCode: nouvelleSelection };
  }

  mettreAJourTitre(modules: ModuleCours[], element: ElementTitre): ModuleCours[] {
    return modules.map((module) => {
      if (element.type === 'module' && module.code === element.code) {
        return { ...module, titre: element.titre };
      }

      if (element.type === 'lecon') {
        return {
          ...module,
          lecons: module.lecons.map((lecon) =>
            lecon.code === element.code ? { ...lecon, titre: element.titre } : lecon,
          ),
        };
      }

      return module;
    });
  }

  premiereLecon(modules: ModuleCours[], moduleCode?: string): string {
    const lecons = moduleCode
      ? modules.find((module) => module.code === moduleCode)?.lecons
      : modules.flatMap((module) => module.lecons);

    return lecons?.[0]?.code ?? '';
  }

  private formaterCode(ordre: number): string {
    return String(ordre).padStart(2, '0');
  }

  private prochainOrdre(codes: string[]): number {
    return Math.max(0, ...codes.map((code) => Number(code.split('.').pop()) || 0)) + 1;
  }
}
