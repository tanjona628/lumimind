import { Injectable } from '@angular/core';

import { Course, CourseCreate } from '../../../../../core/models/cours.model';
import {
  LeconCours,
  ModuleCours,
  leconsTerminales,
  structureContientModuleEtChapitre,
} from '../../creation-cours.models';
import { CreationCoursHelpersService } from '../structure/creation-cours-helpers.service';

export interface CreationCoursSauvegardeContext {
  processus: string;
  ligneProduction: string;
  plan: string;
  fonction: string;
  titre: string;
  description: string;
  objectifs: string;
  publicCible: string;
  niveau: string;
  ton: string;
  pdfUrl: string;
  modules: ModuleCours[];
  modulesGestion: ModuleCours[];
  modeCreationManuelle?: boolean;
  documentSelectionPeutExtraire: boolean;
  documentSelectionEstPdf?: boolean;
  pdfEnregistrementDirect?: boolean;
  documentEnregistrementDirect?: boolean;
  modeDocumentsMultiples?: boolean;
  documentSourceOffice: boolean;
  processusEstProduction: boolean;
  processusEstAdministration: boolean;
}

export interface AnalyseStructureCours {
  modules: ModuleCours[];
  elementsSupprimes: string[];
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPersistenceService {
  verifierAvantSauvegarde(ctx: CreationCoursSauvegardeContext): string | null {
    if (
      !ctx.processus ||
      (ctx.processusEstProduction && (!ctx.ligneProduction || !ctx.plan)) ||
      (ctx.processusEstAdministration && !ctx.ligneProduction)
    ) {
      return 'Veuillez compléter les paramètres PLPF requis avant de sauvegarder.';
    }

    if (!ctx.titre.trim()) {
      return 'Le titre de la consigne est obligatoire.';
    }

    let structureModules: ModuleCours[];
    if (ctx.modeDocumentsMultiples && ctx.modulesGestion.length) {
      structureModules = ctx.modulesGestion;
    } else if (ctx.documentSourceOffice) {
      structureModules = ctx.modules;
    } else if (ctx.modulesGestion.length) {
      structureModules = ctx.modulesGestion;
    } else if (ctx.pdfEnregistrementDirect) {
      structureModules = ctx.modules;
    } else if (ctx.documentEnregistrementDirect) {
      structureModules = ctx.modulesGestion.length ? ctx.modulesGestion : ctx.modules;
    } else if (ctx.documentSelectionPeutExtraire || ctx.pdfUrl.trim()) {
      structureModules = [];
    } else {
      structureModules = ctx.modules;
    }
    const toutesLesLecons = structureModules.flatMap((module) => this.aplatir(module.lecons));
    const leconsAvecContenuRequis = structureModules.flatMap((module) =>
      leconsTerminales(module.lecons),
    );
    const contenusManuelsRequis: Array<{ contenu?: string }> = [];
    if (ctx.modeCreationManuelle) {
      for (const module of structureModules) {
        if (module.lecons.length) {
          contenusManuelsRequis.push(...leconsTerminales(module.lecons));
        } else {
          contenusManuelsRequis.push(module);
        }
      }
    } else {
      contenusManuelsRequis.push(...leconsAvecContenuRequis);
    }
    const documentAssocie =
      ctx.documentSelectionPeutExtraire || !!ctx.pdfUrl.trim() || ctx.documentSourceOffice;

    const pdfSansStructure = !!ctx.pdfEnregistrementDirect && structureModules.length === 0;
    const moduleManuelSansChapitre = ctx.modeCreationManuelle && structureModules.length > 0;
    if (
      !structureContientModuleEtChapitre(structureModules) &&
      !pdfSansStructure &&
      !moduleManuelSansChapitre
    ) {
      return 'Ajoutez au moins un module et un chapitre avant de sauvegarder.';
    }

    if (
      structureModules.some((module) => !module.titre.trim()) ||
      toutesLesLecons.some((lecon) => !lecon.titre.trim()) ||
      (!documentAssocie && contenusManuelsRequis.some((element) => !element.contenu?.trim()))
    ) {
      return 'Ajoutez un document associé ou complétez les leçons avant l’enregistrement.';
    }

    return null;
  }

  construireCoursePayload(
    ctx: CreationCoursSauvegardeContext,
    helpers: CreationCoursHelpersService,
  ): CourseCreate {
    const structureInitiale =
      ctx.modeDocumentsMultiples && ctx.modulesGestion.length
        ? ctx.modulesGestion
        : ctx.documentSourceOffice
          ? ctx.modules
          : ctx.modulesGestion.length
            ? ctx.modulesGestion
            : ctx.modules;
    const structureAnalysee =
      ctx.documentSourceOffice ||
      !ctx.documentSelectionEstPdf ||
      ctx.pdfEnregistrementDirect ||
      ctx.documentEnregistrementDirect
        ? { modules: structureInitiale, elementsSupprimes: [] }
        : this.analyserStructure(structureInitiale);
    const codesConserves = this.codesDeStructure(structureAnalysee.modules);
    const codesSupprimes = new Set(
      [...this.codesDeStructure(structureInitiale)].filter((code) => !codesConserves.has(code)),
    );
    const modulesSource = this.retirerCodesSupprimes(ctx.modules, codesSupprimes);

    return {
      processus_id: ctx.processus,
      ligne_id: ctx.ligneProduction || null,
      plan_id: ctx.plan || null,
      fonction_id: ctx.fonction || null,
      titre: ctx.titre,
      description: ctx.description || ctx.objectifs,
      objectifs: ctx.objectifs,
      public_cible: ctx.publicCible,
      niveau: ctx.niveau,
      ton: ctx.ton,
      pdf_url: ctx.pdfUrl.trim() || null,
      source_modules: modulesSource.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        page_pdf_fin: module.pagePdfFin ?? null,
        contenu_texte: module.contenu ?? null,
        lecons: module.lecons.map((lecon) => helpers.versPayloadLecon(lecon)),
      })),
      modules: structureAnalysee.modules.map((module, moduleIndex) => ({
        id: module.id,
        titre: module.titre.trim(),
        ordre: moduleIndex + 1,
        page_pdf: module.pagePdf ?? null,
        page_pdf_fin: module.pagePdfFin ?? null,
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

  analyserStructure(modules: ModuleCours[]): AnalyseStructureCours {
    const elementsSupprimes: string[] = [];
    const nettoyerLecons = (lecons: LeconCours[], chemin: string): LeconCours[] =>
      lecons.flatMap((lecon) => {
        const cheminLecon = `${chemin} > ${lecon.titre}`;
        const sousChapitres = nettoyerLecons(lecon.sousChapitres ?? [], cheminLecon);
        const possedeContenu = sousChapitres.length > 0 || this.contientContenu(lecon.contenu);
        if (!possedeContenu) {
          elementsSupprimes.push(cheminLecon);
          return [];
        }
        return [{ ...lecon, sousChapitres }];
      });

    const structureNettoyee = modules.flatMap((module) => {
      const lecons = nettoyerLecons(module.lecons, module.titre);
      if (!this.contientContenu(module.contenu) && lecons.length === 0) {
        elementsSupprimes.push(module.titre);
        return [];
      }
      return [{ ...module, lecons }];
    });

    return { modules: structureNettoyee, elementsSupprimes };
  }

  private contientContenu(contenu: string | undefined): boolean {
    if (!contenu?.trim()) return false;
    const texte = contenu
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .trim();
    return !!texte || /<(img|table|video|audio|iframe|svg)\b/i.test(contenu);
  }

  private aplatir(lecons: LeconCours[]): LeconCours[] {
    return lecons.flatMap((lecon) => [lecon, ...this.aplatir(lecon.sousChapitres ?? [])]);
  }

  private codesDeStructure(modules: ModuleCours[]): Set<string> {
    const codes = new Set<string>();
    const ajouterLecons = (lecons: LeconCours[]): void => {
      for (const lecon of lecons) {
        codes.add(lecon.code);
        ajouterLecons(lecon.sousChapitres ?? []);
      }
    };
    for (const module of modules) {
      codes.add(module.code);
      ajouterLecons(module.lecons);
    }
    return codes;
  }

  private retirerCodesSupprimes(
    modules: ModuleCours[],
    codesSupprimes: Set<string>,
  ): ModuleCours[] {
    const filtrerLecons = (lecons: LeconCours[]): LeconCours[] =>
      lecons.flatMap((lecon) => {
        if (codesSupprimes.has(lecon.code)) return [];
        return [
          {
            ...lecon,
            sousChapitres: filtrerLecons(lecon.sousChapitres ?? []),
          },
        ];
      });

    return modules.flatMap((module) => {
      if (codesSupprimes.has(module.code)) return [];
      return [{ ...module, lecons: filtrerLecons(module.lecons) }];
    });
  }
}
