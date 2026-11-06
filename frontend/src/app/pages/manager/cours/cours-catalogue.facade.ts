import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiService, Course, CourseModule, Quiz } from '../../../services/api/api.services';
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
  courseModules: CourseModule[];
};

export interface ProcessusTable {
  processusId: string;
  processusLabel: string;
  cours: CoursCatalogue[];
  isOpen: boolean;
}

@Injectable({ providedIn: 'root' })
export class CoursCatalogueFacade {
  constructor(private readonly api: ApiService) {}

  getCourses(): Observable<CoursCatalogue[]> {
    return this.api
      .getCourses()
      .pipe(map((courses) => courses.map((course) => this.toCatalogueItem(course))));
  }

  getQuizCounts(): Observable<Map<string, number>> {
    return this.api.getQuizzes().pipe(map((quizzes) => this.countQuizzesByCourse(quizzes)));
  }

  submitForValidation(courseId: string): Observable<Course> {
    return this.api.submitCourseForValidation(courseId);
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
        isOpen: true,
      }))
      .sort((a, b) => a.processusLabel.localeCompare(b.processusLabel, 'fr'));
  }

  private countQuizzesByCourse(quizzes: Quiz[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const quiz of quizzes) {
      if (!quiz.cours_id) continue;
      counts.set(quiz.cours_id, (counts.get(quiz.cours_id) ?? 0) + 1);
    }
    return counts;
  }

  private toCatalogueItem(course: Course): CoursCatalogue {
    const modules: ModuleApercu[] = (course.modules ?? []).map((module) => ({
      titre: module.titre,
      duree: `${module.lecons.length} leçon${module.lecons.length === 1 ? '' : 's'}`,
      items: module.lecons.map((lecon) => lecon.titre),
    }));
    const nombreLecons = modules.reduce((total, module) => total + module.items.length, 0);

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
      duree: `${modules.length} module${modules.length === 1 ? '' : 's'} · ${nombreLecons} leçon${nombreLecons === 1 ? '' : 's'}`,
      objectifs: course.objectifs ? [course.objectifs] : [],
      modules,
      courseModules: course.modules ?? [],
      image: '',
    };
  }
}
