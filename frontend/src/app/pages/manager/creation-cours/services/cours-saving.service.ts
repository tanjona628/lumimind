import { Injectable } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

import { CoursApiService } from '../../../../core/api/cours-api.service';
import { Course, CourseCreate, Lesson } from '../../../../core/models/cours.model';
import { DUREE_LECON_DEFAUT_MINUTES } from '../data/modules-demo';
import { ModuleCours } from '../creation-cours.models';
export interface CoursSauvegarde {
  cours: Course;
  lecons: Lesson[];
}

/**
 * Enregistre un cours puis ses leçons.
 *
 * L'API n'accepte pas de lot : chaque leçon est envoyée dans son propre appel,
 * dans l'ordre des modules, avec une numérotation `ordre` continue qui ne retient
 * que les leçons effectivement rédigées.
 */
@Injectable({ providedIn: 'root' })
export class CoursSavingService {
  constructor(private readonly api: CoursApiService) {}

  sauvegarder(course: CourseCreate, modules: ModuleCours[]): Observable<CoursSauvegarde> {
    return this.api.createCourse(course).pipe(
      switchMap((cours) =>
        this.sauvegarderLecons(cours.id, modules).pipe(map((lecons) => ({ cours, lecons }))),
      ),
    );
  }

  private sauvegarderLecons(courseId: string, modules: ModuleCours[]): Observable<Lesson[]> {
    const requetes = this.leconsRedigees(modules).map((lecon, index) =>
      this.api.addLesson(courseId, {
        cours_id: courseId,
        titre: lecon.titre,
        ordre: index + 1,
        contenu_texte: lecon.contenu,
        duree_estimee: DUREE_LECON_DEFAUT_MINUTES,
      }),
    );

    return forkJoin(requetes);
  }

  private leconsRedigees(modules: ModuleCours[]) {
    return modules
      .flatMap((module) => module.lecons)
      .filter((lecon) => lecon.complete && lecon.contenu);
  }
}
