import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import {
  ApiService,
  Course,
  CourseModule,
  CourseScheduleUpdate,
  Quiz,
  QuizAudienceSettings,
} from '../../../services/api/api.services';
import { CoursApercu, ModuleApercu } from './data/cours-apercu';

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
}

@Injectable({ providedIn: 'root' })
export class CoursCatalogueFacade {
  constructor(private readonly api: ApiService) {}

  getCourses(): Observable<CoursCatalogue[]> {
    return this.api
      .getCourses()
      .pipe(map((courses) => courses.map((course) => this.toCatalogueItem(course))));
  }

  updateCourseSchedule(courseId: string, schedule: CourseScheduleUpdate): Observable<Course> {
    return this.api.updateCourseSchedule(courseId, schedule);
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
        for (const quiz of quizzes) {
          if (!quiz.cours_id) continue;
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
              quiz.cours_id,
              (questionCountByCourse.get(quiz.cours_id) ?? 0) + (quiz.questions?.length ?? 0),
            );
            continue;
          }

          associatedQuizCountByCourse.set(
            quiz.cours_id,
            (associatedQuizCountByCourse.get(quiz.cours_id) ?? 0) + 1,
          );
          quizCountByCourse.set(
            quiz.cours_id,
            (quizCountByCourse.get(quiz.cours_id) ?? 0) + 1,
          );
        }
        return { quizCountByCourse, questionCountByCourse, associatedQuizCountByCourse };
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
    const modules: ModuleApercu[] = (course.modules ?? []).map((module) => ({
      titre: module.titre,
      duree: `${module.lecons.length} leçon${module.lecons.length === 1 ? '' : 's'}`,
      items: module.lecons.map((lecon) => lecon.titre),
    }));
    const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);
    const nombreDocuments =
      course.documents?.length ||
      [course.pdf_url, course.docx_url, course.pptx_url, course.xlsx_url].filter(Boolean).length;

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
      objectifs: course.objectifs ? [course.objectifs] : [],
      modules,
      courseModules: course.modules ?? [],
      image: '',
    };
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
