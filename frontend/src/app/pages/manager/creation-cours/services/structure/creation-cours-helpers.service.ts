import { Injectable } from '@angular/core';

import { DocxPreviewLesson } from '../../../../../core/api/cours-api.service';
import {
  CourseLessonCreate,
  CourseModule,
  CourseModuleCreate,
  Lesson,
} from '../../../../../services/api/api.services';
import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from './arborescence.service';

@Injectable({ providedIn: 'root' })
export class CreationCoursHelpersService {
  adapterModuleCours(module: CourseModule, moduleIndex: number): ModuleCours {
    const code = String(moduleIndex + 1).padStart(2, '0');
    return {
      id: module.id,
      code,
      titre: module.titre,
      pagePdf: module.page_pdf ?? undefined,
      pagePdfFin: module.page_pdf_fin ?? undefined,
      contenu: module.contenu_texte ?? undefined,
      lecons: module.lecons.map((lecon, index) =>
        this.adapterLeconCours(lecon, code, [index + 1]),
      ),
    };
  }

  adapterLeconCours(lecon: Lesson, moduleCode: string, chemin: number[]): LeconCours {
    const sousChapitres = (lecon.sous_chapitres ?? []).map((sousChapitre, index) =>
      this.adapterLeconCours(sousChapitre, moduleCode, [...chemin, index + 1]),
    );
    const contenu = sousChapitres.length ? '' : lecon.contenu_texte ?? '';
    return {
      id: lecon.id,
      code: `${moduleCode}.${chemin.join('.')}`,
      titre: lecon.titre,
      complete: Boolean(contenu.trim()),
      contenu,
      pagePdf: lecon.page_pdf ?? undefined,
      pagePdfFin: lecon.page_pdf_fin ?? undefined,
      sousChapitres,
    };
  }

  adapterSourceModuleCours(module: CourseModuleCreate, moduleIndex: number): ModuleCours {
    const code = String(moduleIndex + 1).padStart(2, '0');
    return {
      id: module.id,
      code,
      titre: module.titre,
      pagePdf: module.page_pdf ?? undefined,
      pagePdfFin: module.page_pdf_fin ?? undefined,
      contenu: module.contenu_texte ?? undefined,
      lecons: module.lecons.map((lecon, index) =>
        this.adapterSourceLeconCours(lecon, code, [index + 1]),
      ),
    };
  }

  adapterSourceLeconCours(
    lecon: CourseLessonCreate,
    moduleCode: string,
    chemin: number[],
  ): LeconCours {
    const sousChapitres = (lecon.sous_chapitres ?? []).map((sousChapitre, index) =>
      this.adapterSourceLeconCours(sousChapitre, moduleCode, [...chemin, index + 1]),
    );
    const contenu = sousChapitres.length ? '' : lecon.contenu_texte ?? '';
    return {
      id: lecon.id,
      code: `${moduleCode}.${chemin.join('.')}`,
      titre: lecon.titre,
      complete: Boolean(contenu.trim()),
      contenu,
      pagePdf: lecon.page_pdf ?? undefined,
      pagePdfFin: lecon.page_pdf_fin ?? undefined,
      sousChapitres,
    };
  }

  versPayloadLecon(lecon: LeconCours): CourseLessonCreate {
    const sousChapitres = lecon.sousChapitres ?? [];
    return {
      id: lecon.id,
      titre: lecon.titre.trim(),
      page_pdf: lecon.pagePdf ?? null,
      page_pdf_fin: lecon.pagePdfFin ?? null,
      contenu_texte: sousChapitres.length ? '' : lecon.contenu,
      duree_estimee: 15,
      sous_chapitres: sousChapitres.map((sousChapitre) =>
        this.versPayloadLecon(sousChapitre),
      ),
    };
  }

  copierLecon(lecon: LeconCours): LeconCours {
    return {
      ...lecon,
      sousChapitres: (lecon.sousChapitres ?? []).map((sousChapitre) =>
        this.copierLecon(sousChapitre),
      ),
    };
  }

  adapterLeconDocx(lecon: DocxPreviewLesson): LeconCours {
    const sousChapitres = lecon.sousChapitres.map((child) => this.adapterLeconDocx(child));
    const contenu = sousChapitres.length ? '' : lecon.contenu;
    return {
      code: lecon.code,
      titre: lecon.titre,
      complete: sousChapitres.length ? false : lecon.complete,
      contenu,
      pagePdf: lecon.pagePdf,
      sousChapitres,
    };
  }

  trouverPagePdfParCode(
    modules: ModuleCours[],
    arborescenceService: ArborescenceService,
    code: string,
  ): number | undefined {
    const trouverPremierePage = (lecons: LeconCours[]): number | undefined => {
      for (const lecon of lecons) {
        if (lecon.pagePdf) {
          return lecon.pagePdf;
        }
        const pageDescendant = trouverPremierePage(lecon.sousChapitres ?? []);
        if (pageDescendant !== undefined) {
          return pageDescendant;
        }
      }
      return undefined;
    };

    const module = modules.find((item) => item.code === code);
    if (module) {
      if (module.pagePdf) {
        return module.pagePdf;
      }
      return trouverPremierePage(module.lecons);
    }

    const lecons = arborescenceService.aplatirLecons(modules.flatMap((item) => item.lecons));
    const lecon = lecons.find((item) => item.code === code);
    return lecon?.pagePdf ?? trouverPremierePage(lecons.filter((item) => item.code.startsWith(code)));
  }
}
