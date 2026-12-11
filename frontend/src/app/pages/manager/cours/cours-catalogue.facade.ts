import { Injectable } from '@angular/core';
import { Observable, forkJoin, from, map, of, switchMap } from 'rxjs';

import {
  ApiService,
  Course,
  CourseDocument,
  CourseModule,
  CourseModuleCreate,
  CourseScheduleUpdate,
  Quiz,
  QuizAudienceSettings,
} from '../../../services/api/api.services';
import { CreationCoursDocumentService } from '../creation-cours/services/documents/creation-cours-document.service';
import { CoursApercu, DocumentApercu, ModuleApercu } from './data/cours-apercu';

interface LeconApercuSource {
  titre: string;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  sous_chapitres?: LeconApercuSource[];
}

export type CoursCatalogue = Omit<CoursApercu, 'statut'> & {
  statut: string;
  numero_version?: number;
  commentaire_correction?: string | null;
  ligneId: string;
  planId: string;
  fonctionId: string;
  processusLabel: string;
  ligneLabel: string;
  planLabel: string;
  fonctionLabel: string;
  assignationMatricule?: string;
  assignationNom?: string;
  assignationIds?: string[];
  assignationGroupeIds?: string[];
  assignerTousUtilisateurs?: boolean;
  assignationExclueIds?: string[];
  assignations?: Array<{ id: string; matricule: string | null; nom: string }>;
  datePublicationPrevue?: string | null;
  dateFinAcces?: string | null;
  courseModules: CourseModule[];
  documents?: CourseDocument[];
  sourceModules?: CourseModuleCreate[];
  pdfUrl?: string | null;
  docxUrl?: string | null;
  pptxUrl?: string | null;
  xlsxUrl?: string | null;
  documentsApercu?: DocumentApercu[];
  banqueQuestionsParModule?: boolean;
  nombreDocuments: number;
};

export interface ProcessusTable {
  processusId: string;
  processusLabel: string;
  cours: CoursCatalogue[];
  isOpen: boolean;
}

export interface QuizStatistics {
  quizCountByCourse: Map<string, number>;
  questionCountByCourse: Map<string, number>;
  associatedQuizCountByCourse: Map<string, number>;
  quizzesByCourse: Map<string, Quiz[]>;
}

@Injectable({ providedIn: 'root' })
export class CoursCatalogueFacade {
  constructor(
    private readonly api: ApiService,
    private readonly documentService: CreationCoursDocumentService,
  ) {}

  getCourses(): Observable<CoursCatalogue[]> {
    return this.api
      .getCourses()
      .pipe(map((courses) => courses.map((course) => this.toCatalogueItem(course))));
  }

  getExcelTocSupplement(course: CoursCatalogue): Observable<ModuleApercu[]> {
    const documentsExcel = (course.documents ?? []).filter((document) => document.format === 'xlsx');
    const documentsAExtraire: Array<{
      id?: string;
      nom: string;
      charger: () => Observable<Blob>;
    }> = documentsExcel
      .filter((document) => !document.source_modules?.length)
      .map((document) => ({
        id: document.id,
        nom: document.nom,
        charger: () => this.api.getCourseDocumentById(course.id, document.id),
      }));

    if (!documentsExcel.length && course.xlsxUrl) {
      documentsAExtraire.push({
        id: undefined,
        nom: `${course.titre}.xlsx`,
        charger: () => this.api.getCourseDocument(course.id, 'xlsx'),
      });
    }

    if (!documentsAExtraire.length) return of([]);

    return forkJoin(
      documentsAExtraire.map(({ id, nom, charger }) =>
        charger().pipe(
          switchMap((blob) =>
            from(
              this.documentService.extrairePlanExcel(
                new File([blob], nom, {
                  type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                }),
              ),
            ),
          ),
          map((modules) =>
            modules.map((module) =>
              this.moduleApercu(
                module.titre,
                module.lecons.map((lecon) => lecon.titre),
                {
                  key: `${id ?? 'legacy:xlsx'}:${module.titre}`,
                  document: nom,
                  documentId: id,
                  documentFormat: 'xlsx',
                },
              ),
            ),
          ),
        ),
      ),
    ).pipe(map((modules) => modules.flat()));
  }

  getPowerPointTocSupplement(course: CoursCatalogue): Observable<ModuleApercu[]> {
    const documentsPowerPoint = (course.documents ?? []).filter(
      (document) => document.format === 'pptx',
    );
    const documentsAExtraire: Array<{
      id?: string;
      nom: string;
      charger: () => Observable<Blob>;
    }> = documentsPowerPoint
      .filter((document) => !document.source_modules?.length)
      .map((document) => ({
        id: document.id,
        nom: document.nom,
        charger: () => this.api.getCourseDocumentById(course.id, document.id),
      }));

    if (!documentsPowerPoint.length && course.pptxUrl) {
      documentsAExtraire.push({
        id: undefined,
        nom: `${course.titre}.pptx`,
        charger: () => this.api.getCourseDocument(course.id, 'pptx'),
      });
    }

    if (!documentsAExtraire.length) return of([]);

    return forkJoin(
      documentsAExtraire.map(({ id, nom, charger }) =>
        charger().pipe(
          switchMap((blob) =>
            from(
              this.documentService.extrairePlanPowerPoint(
                new File([blob], nom, {
                  type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                }),
              ),
            ),
          ),
          map((modules) =>
            modules.map((module) =>
              this.moduleApercu(
                module.titre,
                module.lecons.map((lecon) => lecon.titre),
                {
                  key: `${id ?? 'legacy:pptx'}:${module.titre}`,
                  document: nom,
                  documentId: id,
                  documentFormat: 'pptx',
                },
              ),
            ),
          ),
        ),
      ),
    ).pipe(map((modules) => modules.flat()));
  }

  updateCourseSchedule(courseId: string, schedule: CourseScheduleUpdate): Observable<Course> {
    return this.api.updateCourseSchedule(courseId, schedule);
  }

  updateCourseObjectives(courseId: string, objectifs: string): Observable<Course> {
    return this.api.updateCourse(courseId, { objectifs });
  }

  getCoursePreviewDocument(courseId: string, document: DocumentApercu): Observable<Blob> {
    if (document.id) return this.api.getCourseDocumentById(courseId, document.id);
    if (document.format === 'pdf') return this.api.getCoursePdf(courseId);
    return this.api.getCourseDocument(courseId, document.format);
  }

  updateQuizSchedule(
    quizId: string,
    publicationDate: string | null,
    audience: QuizAudienceSettings,
    endDate?: string | null,
  ): Observable<Quiz> {
    return this.api.updateQuizSchedule(quizId, publicationDate, audience, endDate);
  }

  publishQuiz(quizId: string): Observable<Quiz> {
    return this.api.publishQuiz(quizId);
  }

  getQuizCounts(): Observable<Map<string, number>> {
    return this.getQuizStatistics().pipe(map((statistics) => statistics.quizCountByCourse));
  }

  getQuizStatistics(): Observable<QuizStatistics> {
    return this.api.getQuizzes().pipe(
      map((quizzes) => {
        const quizCountByCourse = new Map<string, number>();
        const questionCountByCourse = new Map<string, number>();
        const associatedQuizCountByCourse = new Map<string, number>();
        const quizzesByCourse = new Map<string, Quiz[]>();
        for (const quiz of quizzes) {
          const courseId = quiz.cours_id ?? quiz.settings?.courseId;
          if (!courseId) continue;
          const settings = quiz.settings as
            | { questionBank?: boolean }
            | undefined;
          const estBanqueDeQuestions =
            settings?.questionBank === true ||
            (settings?.questionBank === undefined &&
              quiz.module_id !== null &&
              quiz.module_id !== undefined &&
              quiz.settings === undefined);

          if (estBanqueDeQuestions) {
            questionCountByCourse.set(
              courseId,
              (questionCountByCourse.get(courseId) ?? 0) + (quiz.questions?.length ?? 0),
            );
            continue;
          }

          associatedQuizCountByCourse.set(
            courseId,
            (associatedQuizCountByCourse.get(courseId) ?? 0) + 1,
          );
          quizCountByCourse.set(
            courseId,
            (quizCountByCourse.get(courseId) ?? 0) + 1,
          );
          const courseQuizzes = quizzesByCourse.get(courseId) ?? [];
          courseQuizzes.push(quiz);
          quizzesByCourse.set(courseId, courseQuizzes);
        }
        return {
          quizCountByCourse,
          questionCountByCourse,
          associatedQuizCountByCourse,
          quizzesByCourse,
        };
      }),
    );
  }

  delete(courseId: string): Observable<{ message: string }> {
    return this.api.deleteCourse(courseId);
  }

  groupByProcessus(courses: CoursCatalogue[]): ProcessusTable[] {
    const groupesParProcessus = new Map<string, { processusLabel: string; cours: CoursCatalogue[] }>();
    for (const course of courses) {
      const processusId = course.categorie || 'sans-processus';
      const processusLabel = course.processusLabel || 'Sans processus';
      const groupe = groupesParProcessus.get(processusId) || { processusLabel, cours: [] };
      groupe.cours.push(course);
      groupesParProcessus.set(processusId, groupe);
    }
    return [...groupesParProcessus.entries()]
      .map(([processusId, { processusLabel, cours }]) => ({
        processusId,
        processusLabel,
        cours: cours.sort((a, b) => a.titre.localeCompare(b.titre, 'fr')),
        isOpen: false,
      }))
      .sort((a, b) => a.processusLabel.localeCompare(b.processusLabel, 'fr'));
  }

  private toCatalogueItem(course: Course): CoursCatalogue {
    const adapterModulesSource = (
      modules: Course['source_modules'] = [],
      metadata: Partial<ModuleApercu> = {},
    ): ModuleApercu[] =>
      (modules ?? []).map((module, index) => {
        const items = (module.lecons ?? []).flatMap((lecon) => this.titresLeconsSource(lecon));
        return this.moduleApercu(module.titre, items, {
          ...metadata,
          key: `${metadata.documentId ?? metadata.documentFormat ?? 'source'}:${module.id ?? module.ordre ?? index + 1}`,
          ordre: module.ordre ?? index + 1,
          pageDebut: this.premierePage(module),
          pageFin: module.page_pdf_fin ?? undefined,
        });
      });
    const formatCours = this.formatPrincipal(course);
    const documentsCours = course.documents ?? [];
    const metadataModulesCours =
      documentsCours.length === 1
        ? {
            document: documentsCours[0].nom,
            documentId: documentsCours[0].id,
            documentFormat: documentsCours[0].format,
          }
        : !documentsCours.length && formatCours
          ? {
              document: `Document ${formatCours.toUpperCase()} principal`,
              documentFormat: formatCours,
            }
          : {};
    const modulesDuCours: ModuleApercu[] = (course.modules ?? []).map((module, index) => {
      const items = (module.lecons ?? []).flatMap((lecon) => this.titresLeconsSource(lecon));
      return this.moduleApercu(module.titre, items, {
        ...metadataModulesCours,
        key: `${metadataModulesCours.documentId ?? metadataModulesCours.documentFormat ?? 'course'}:${module.id ?? module.ordre ?? index + 1}`,
        ordre: module.ordre,
        pageDebut: this.premierePage(module),
        pageFin: module.page_pdf_fin ?? undefined,
      });
    });
    const modulesParDocument = (course.documents ?? []).flatMap((document) =>
      adapterModulesSource(document.source_modules, {
        document: document.nom,
        documentId: document.id,
        documentFormat: document.format,
      }),
    );
    const formatPrincipal = this.formatPrincipal(course);
    const metadataSourceLegacy =
      documentsCours.length === 1
        ? {
            document: documentsCours[0].nom,
            documentId: documentsCours[0].id,
            documentFormat: documentsCours[0].format,
          }
        : {
            document: formatPrincipal
              ? `Document ${formatPrincipal.toUpperCase()} principal`
              : 'Document principal',
            documentFormat: formatPrincipal ?? undefined,
          };
    const modulesSourceLegacy = adapterModulesSource(course.source_modules, metadataSourceLegacy);
    const signatureModules = (modules: ModuleApercu[]): string =>
      JSON.stringify(modules.map(({ titre, items }) => [titre, items]));
    const sourceLegacyDejaPresente = (course.documents ?? []).some(
      (document) =>
        signatureModules(adapterModulesSource(document.source_modules)) ===
        signatureModules(adapterModulesSource(course.source_modules)),
    );
    const modulesSourceComplets = [
      ...(sourceLegacyDejaPresente ? [] : modulesSourceLegacy),
      ...modulesParDocument,
    ];
    const modules = modulesSourceComplets.length ? modulesSourceComplets : modulesDuCours;
    const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);
    const documentsApercu = this.documentsApercu(course);
    const nombreDocuments = documentsApercu.length;

    return {
      id: course.id,
      titre: course.titre,
      description: course.description ?? '',
      statut: course.statut,
      numero_version: course.numero_version ?? 0,
      commentaire_correction: course.commentaire_correction ?? null,
      categorie: course.processus_source_id ?? course.processus_id,
      ligneId: course.ligne_source_id ?? course.ligne_id ?? '',
      planId: course.plan_source_id ?? course.plan_id ?? '',
      fonctionId: course.fonction_source_id ?? course.fonction_id ?? '',
      processusLabel: course.processus_label ?? '',
      ligneLabel: course.ligne_label ?? '',
      planLabel: course.plan_label ?? '',
      fonctionLabel: course.fonction_label ?? '',
      assignationMatricule:
        course.assignations
          ?.map((assignee) => assignee.matricule)
          .filter(Boolean)
          .join(', ') ??
        course.assignation_matricule ??
        '',
      assignationNom:
        course.assignations?.map((assignee) => assignee.nom).join(', ') ??
        course.assignation_nom ??
        '',
      assignationIds:
        course.assignation_utilisateur_ids?.length ||
        course.assignation_groupe_ids?.length ||
        course.assigner_tous_utilisateurs
          ? course.assignation_utilisateur_ids ?? []
          : course.assignations?.length
          ? course.assignations.map((assignee) => assignee.id)
          : course.assignation_ids?.length
            ? course.assignation_ids
            : course.assignation_id
              ? [course.assignation_id]
              : course.assignation_matricule
                ? [course.assignation_matricule]
                : [],
      assignationGroupeIds: course.assignation_groupe_ids ?? [],
      assignerTousUtilisateurs: course.assigner_tous_utilisateurs ?? false,
      assignationExclueIds: course.assignation_exclue_ids ?? [],
      assignations: course.assignations ?? [],
      datePublicationPrevue: course.date_publication_prevue ?? null,
      dateFinAcces: course.date_fin_acces ?? null,
      banqueQuestionsParModule: this.contientRognage(course),
      nombreDocuments,
      duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
      objectifs: course.objectifs ? this.decouperObjectifs(course.objectifs) : [],
      modules,
      courseModules: course.modules ?? [],
      documents: course.documents ?? [],
      sourceModules: course.source_modules ?? [],
      pdfUrl: course.pdf_url ?? null,
      docxUrl: course.docx_url ?? null,
      pptxUrl: course.pptx_url ?? null,
      xlsxUrl: course.xlsx_url ?? null,
      documentsApercu,
      image: '',
    };
  }

  private moduleApercu(
    titre: string,
    items: string[],
    metadata: Partial<ModuleApercu> = {},
  ): ModuleApercu {
    return {
      ...metadata,
      titre,
      duree: `${items.length} leçon${items.length === 1 ? '' : 's'}`,
      items,
    };
  }

  private titresLeconsSource(lecon: LeconApercuSource): string[] {
    return [
      lecon.titre,
      ...(lecon.sous_chapitres ?? []).flatMap((sousChapitre) =>
        this.titresLeconsSource(sousChapitre),
      ),
    ];
  }

  private premierePage(module: CourseModuleCreate | CourseModule): number | undefined {
    if (module.page_pdf && module.page_pdf > 0) return module.page_pdf;
    const premierePageLecon = (lecons: LeconApercuSource[]): number | undefined => {
      for (const lecon of lecons) {
        if (lecon.page_pdf && lecon.page_pdf > 0) return lecon.page_pdf;
        const pageSousChapitre = premierePageLecon(lecon.sous_chapitres ?? []);
        if (pageSousChapitre) return pageSousChapitre;
      }
      return undefined;
    };
    return premierePageLecon(module.lecons ?? []);
  }

  private documentsApercu(course: Course): DocumentApercu[] {
    const documents: DocumentApercu[] = (course.documents ?? []).map((document) => ({
      key: document.id,
      id: document.id,
      nom: document.nom,
      format: document.format,
      legacy: false,
      nombreElements: document.source_modules?.length
        ? document.source_modules.reduce(
          (total, module) =>
            total + (module.lecons ?? []).reduce((count, lecon) => count + this.titresLeconsSource(lecon).length, 0),
          0,
        )
        : undefined,
    }));
    const formatsDejaRepresentes = new Set((course.documents ?? []).map((document) => document.format));
    const documentsLegacy: Array<{
      format: DocumentApercu['format'];
      disponible: string | null | undefined;
    }> = [
      { format: 'pdf', disponible: course.pdf_url },
      { format: 'docx', disponible: course.docx_url },
      { format: 'pptx', disponible: course.pptx_url },
      { format: 'xlsx', disponible: course.xlsx_url },
    ];
    for (const { format, disponible } of documentsLegacy) {
      if (!disponible || formatsDejaRepresentes.has(format)) continue;
      documents.push({
        key: `legacy:${format}`,
        nom: `Document ${format.toUpperCase()}`,
        format,
        legacy: true,
        nombreElements:
          format === 'xlsx'
            ? undefined
            : this.compterLeconsSource(course.source_modules ?? []) || undefined,
      });
    }
    return documents;
  }

  private compterLeconsSource(modules: CourseModuleCreate[]): number {
    return modules.reduce(
      (total, module) =>
        total + (module.lecons ?? []).reduce((count, lecon) => count + this.titresLeconsSource(lecon).length, 0),
      0,
    );
  }

  private decouperObjectifs(valeur: string): string[] {
    return valeur
      .split(/\r?\n/)
      .map((objectif) => objectif.trim())
      .filter(Boolean);
  }

  private formatPrincipal(course: Course): DocumentApercu['format'] | null {
    if (course.pdf_url) return 'pdf';
    if (course.docx_url) return 'docx';
    if (course.pptx_url) return 'pptx';
    if (course.xlsx_url) return 'xlsx';
    return null;
  }

  private contientRognage(course: Course): boolean {
    type LeconSource = {
      contenu_texte?: string | null;
      sous_chapitres?: LeconSource[];
    };
    type ModuleSource = {
      contenu_texte?: string | null;
      lecons?: LeconSource[];
    };
    const contenuRogne = (contenu: string | null | undefined): boolean =>
      typeof contenu === 'string' && /data-rognage-id\s*=/.test(contenu);
    const leconContientRognage = (lecon: LeconSource): boolean =>
      contenuRogne(lecon.contenu_texte) ||
      (lecon.sous_chapitres ?? []).some((sousChapitre) =>
        leconContientRognage(sousChapitre),
      );
    const moduleContientRognage = (module: ModuleSource): boolean =>
      contenuRogne(module.contenu_texte) ||
      (module.lecons ?? []).some((lecon) => leconContientRognage(lecon));

    return (
      (course.modules ?? []).some((module) => moduleContientRognage(module)) ||
      (course.source_modules ?? []).some((module) => moduleContientRognage(module))
    );
  }
}
