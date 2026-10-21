import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { CoursApiService } from '../../../../core/api/cours-api.service';
import { DocxPreview } from '../../../../core/api/cours-api.service';
import {
  Course,
  CourseCreate,
  CourseUpdate,
  Lesson,
} from '../../../../core/models/cours.model';

export interface CoursSauvegarde {
  cours: Course;
  lecons: Lesson[];
}

@Injectable({ providedIn: 'root' })
export class CoursSavingService {
  constructor(private readonly api: CoursApiService) {}

  sauvegarder(course: CourseCreate, courseId?: string): Observable<CoursSauvegarde> {
    const sauvegarde = courseId
      ? this.api.updateCourse(courseId, course as CourseUpdate)
      : this.api.createCourse(course);

    return sauvegarde.pipe(
      map((cours) => ({
        cours,
        lecons: cours.modules?.flatMap((module) => this.aplatir(module.lecons)) ?? [],
      })),
    );
  }

  sauvegarderPdf(courseId: string, file: File): Observable<Course> {
    return this.api.uploadCoursePdf(courseId, file);
  }

  previsualiserDocx(file: File): Observable<DocxPreview> {
    return this.api.previewCourseDocx(file);
  }

  chargerApercuDocx(previewId: string): Observable<Blob> {
    return this.api.getDocxPreviewPdf(previewId);
  }

  sauvegarderDocx(courseId: string, file: File): Observable<Course> {
    return this.api.uploadCourseDocx(courseId, file);
  }

  private aplatir(lecons: Lesson[]): Lesson[] {
    return lecons.flatMap((lecon) => [lecon, ...this.aplatir(lecon.sous_chapitres ?? [])]);
  }
}
