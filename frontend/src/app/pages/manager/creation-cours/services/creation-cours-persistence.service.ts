import { Injectable } from '@angular/core';

import { Course, CourseCreate } from '../../../../core/models/cours.model';
import {
  LeconCours,
  ModuleCours,
  leconsTerminales,
  structureContientModuleEtChapitre,
} from '../creation-cours.models';
import { CreationCoursHelpersService } from './creation-cours-helpers.service';

export interface CreationCoursSauvegardeContext {
  processus: string;
  ligneProduction: string;
  plan: string;
  fonction: string;
  assignationIds: string[];
  assignationGroupIds: string[];
  assignerTousUtilisateurs: boolean;
  assignationExclueIds: string[];
  titre: string;
  description: string;
  objectifs: string;
  publicCible: string;
  niveau: string;
  ton: string;
  pdfUrl: string;
  modules: ModuleCours[];
  modulesGestion: ModuleCours[];
  documentSelectionPeutExtraire: boolean;
  processusEstProduction: boolean;
  processusEstAdministration: boolean;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPersistenceService {
  verifierAvantSauvegarde(ctx: CreationCoursSauvegardeContext): string | null {
    if (
      !ctx.processus ||
      (ctx.processusEstProduction && (!ctx.ligneProduction || !ctx.plan || !ctx.fonction)) ||
      (ctx.processusEstAdministration && !ctx.ligneProduction)
    ) {
      return 'Veuillez compléter les paramètres PLPF requis avant de sauvegarder.';
    }

    if (!ctx.titre.trim()) {
      return 'Le titre du cours est obligatoire.';
    }

    const structureModules = ctx.modulesGestion;
    const toutesLesLecons = structureModules.flatMap((module) => this.aplatir(module.lecons));
    const leconsAvecContenuRequis = structureModules.flatMap((module) => leconsTerminales(module.lecons));
    const pdfAssocie = ctx.documentSelectionPeutExtraire || !!ctx.pdfUrl.trim();

    if (!structureContientModuleEtChapitre(structureModules)) {
      return 'Ajoutez au moins un module et un chapitre avant de sauvegarder.';
    }

    if (
      structureModules.some((module) => !module.titre.trim()) ||
      toutesLesLecons.some((lecon) => !lecon.titre.trim()) ||
      (!pdfAssocie && leconsAvecContenuRequis.some((lecon) => !lecon.contenu.trim()))
    ) {
      return 'Ajoutez un PDF ou complétez les leçons avant l’enregistrement.';
    }

    return null;
  }

  construireCoursePayload(
    ctx: CreationCoursSauvegardeContext,
    helpers: CreationCoursHelpersService,
  ): CourseCreate {
    const structureModules = ctx.modulesGestion.length ? ctx.modulesGestion : ctx.modules;

    return {
      processus_id: ctx.processus,
      ligne_id: ctx.ligneProduction || null,
      plan_id: ctx.plan || null,
      fonction_id: ctx.fonction || null,
      assignation_ids: ctx.assignationIds,
      assignation_groupe_ids: ctx.assignationGroupIds,
      assignation_id: ctx.assignationIds[0] ?? null,
      assigner_tous_utilisateurs: ctx.assignerTousUtilisateurs,
      assignation_exclue_ids: ctx.assignationExclueIds,
      titre: ctx.titre,
      description: ctx.description || ctx.objectifs,
      objectifs: ctx.objectifs,
      public_cible: ctx.publicCible,
      niveau: ctx.niveau,
      ton: ctx.ton,
      pdf_url: ctx.pdfUrl.trim() || null,
      source_modules: ctx.modules.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        contenu_texte: module.contenu ?? null,
        lecons: module.lecons.map((lecon) => helpers.versPayloadLecon(lecon)),
      })),
      modules: structureModules.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        contenu_texte: module.contenu ?? null,
        lecons: module.lecons.map((lecon) => helpers.versPayloadLecon(lecon)),
      })),
    };
  }

  recupererModulesDepuisCours(
    cours: Course,
    helpers: CreationCoursHelpersService,
  ): { modules: ModuleCours[]; modulesGestion: ModuleCours[] } {
    const modulesGestion = (cours.modules ?? []).map((module, moduleIndex) =>
      helpers.adapterModuleCours(module, moduleIndex),
    );
    const modules = cours.source_modules?.length
      ? cours.source_modules.map((module, moduleIndex) =>
          helpers.adapterSourceModuleCours(module, moduleIndex),
        )
      : modulesGestion;

    return { modulesGestion, modules };
  }

  toLeconsForModule(modules: ModuleCours[]): LeconCours[] {
    return modules.flatMap((module) => module.lecons);
  }

  private aplatir(lecons: LeconCours[]): LeconCours[] {
    return lecons.flatMap((lecon) => [lecon, ...this.aplatir(lecon.sousChapitres ?? [])]);
  }

}
