import { Injectable } from '@angular/core';

import { LeconCours, ModuleCours } from '../creation-cours.models';
import { ArborescenceService } from './arborescence.service';
import { CreationCoursHelpersService } from './creation-cours-helpers.service';

export interface SelectionVue {
  selectionCode: string;
  pagePdf?: number;
  ouvrirPdf: boolean;
  ouvrirEditeur: boolean;
  ouvrirIa: boolean;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursSelectionService {
  calculerSelection(
    modules: ModuleCours[],
    code: string,
    arborescenceService: ArborescenceService,
    helpers: CreationCoursHelpersService,
  ): { selectionCode: string; pagePdf?: number } {
    return {
      selectionCode: code,
      pagePdf: helpers.trouverPagePdfParCode(modules, arborescenceService, code),
    };
  }

  determinerActionSelection(
    modules: ModuleCours[],
    code: string,
    pdfUrl: string,
    documentSelectionPeutExtraire: boolean,
    arborescenceService: ArborescenceService,
    helpers: CreationCoursHelpersService,
  ): SelectionVue {
    const { selectionCode, pagePdf } = this.calculerSelection(
      modules,
      code,
      arborescenceService,
      helpers,
    );

    const hasPdfUrl = !!pdfUrl.trim();
    const shouldOpenPdf = !!pagePdf && hasPdfUrl;
    const shouldOpenEditor = !shouldOpenPdf && (!!pagePdf || !!documentSelectionPeutExtraire);

    return {
      selectionCode,
      pagePdf,
      ouvrirPdf: shouldOpenPdf,
      ouvrirEditeur: shouldOpenEditor,
      ouvrirIa: false,
    };
  }

  calculerCompteurs(modules: ModuleCours[], arborescenceService: ArborescenceService): {
    total: number;
    completes: number;
  } {
    const lecons = arborescenceService.aplatirLecons(modules.flatMap((module) => module.lecons));
    return {
      total: lecons.length,
      completes: lecons.filter((lecon) => lecon.complete).length,
    };
  }

  compterLecons(lecons: LeconCours[]): number {
    return lecons.reduce((total, lecon) => total + 1 + this.compterLecons(lecon.sousChapitres ?? []), 0);
  }
}
