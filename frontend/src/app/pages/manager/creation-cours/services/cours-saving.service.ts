import { Injectable } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

import { CoursApiService } from '../../../../core/api/cours-api.service';
import {
  Course,
  CourseCreate,
  CourseModuleCreate,
  CourseUpdate,
  Lesson,
} from '../../../../core/models/cours.model';
import { DUREE_LECON_DEFAUT_MINUTES } from '../data/modules-demo';
import { ModuleCours } from '../creation-cours.models';

export interface CoursSauvegarde {
  cours: Course;
  lecons: Lesson[];
}

@Injectable({ providedIn: 'root' })
export class CoursSavingService {
  constructor(private readonly api: CoursApiService) {}

  sauvegarder(course: CourseCreate, modules: ModuleCours[], courseId?: string): Observable<CoursSauvegarde> {
    const { modules: _modules, ...payload }: CourseUpdate & { modules?: CourseModuleCreate[] } = course;
    const cours = courseId ? this.api.updateCourse(courseId, payload) : this.api.createCourse(course);

    return cours.pipe(
      switchMap((coursEnregistre) =>
        this.sauvegarderLecons(coursEnregistre.id, modules).pipe(
          map((lecons) => ({ cours: coursEnregistre, lecons })),
        ),
      ),
    );
  }

  private sauvegarderLecons(courseId: string, modules: ModuleCours[]): Observable<Lesson[]> {
    const lecons = modules.flatMap((module) => module.lecons);
    const requetes = lecons.map((lecon, index) => {
      const payload = {
        titre: lecon.titre,
        ordre: index + 1,
        contenu_texte: lecon.contenu,
        duree_estimee: DUREE_LECON_DEFAUT_MINUTES,
      };

      if (lecon.id) {
        return this.api.updateLesson(courseId, lecon.id, payload);
      }

      return this.api.addLesson(courseId, {
        cours_id: courseId,
        ...payload,
      });
    });

    return requetes.length ? forkJoin(requetes) : of([]);
  }
}
