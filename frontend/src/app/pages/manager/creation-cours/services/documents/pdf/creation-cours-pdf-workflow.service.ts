import { Injectable } from '@angular/core';
import {
  ModuleCours,
  RognagePdfValide,
} from '../../../creation-cours.models';
import { CreationCoursRognageService } from './creation-cours-rognage.service';

export interface ResultatRognagesPdf {
  modules: ModuleCours[];
  selectionCode?: string;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfWorkflowService {
  private ordreContenu = 0;

  constructor(private readonly rognage: CreationCoursRognageService) {}

  prochainOrdreContenu(): number {
    return ++this.ordreContenu;
  }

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

  retirerRognage(modules: ModuleCours[], rognage: RognagePdfValide): ModuleCours[] {
    return this.rognage.retirerRognageDesModules(modules, rognage);
  }

  private contientElement(modules: ModuleCours[], code: string): boolean {
    const contientLecon = (lecons: ModuleCours['lecons']): boolean =>
      lecons.some((lecon) => lecon.code === code || contientLecon(lecon.sousChapitres ?? []));
    return modules.some((module) => module.code === code || contientLecon(module.lecons));
  }
}
