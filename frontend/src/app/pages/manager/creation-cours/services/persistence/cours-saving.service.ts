import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { CoursApiService } from '../../../../../core/api/cours-api.service';
import { DocxPreview } from '../../../../../core/api/cours-api.service';
import {
  Course,
  CourseCreate,
  CourseDocument,
  CourseModuleCreate,
  CourseUpdate,
  Lesson,
} from '../../../../../core/models/cours.model';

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

  chargerPdf(courseId: string): Observable<Blob> {
    return this.api.getCoursePdf(courseId);
  }

  previsualiserDocx(file: File): Observable<DocxPreview> {
    return this.api.previewCourseDocx(file);
  }

  sauvegarderDocx(courseId: string, file: File): Observable<Course> {
    return this.api.uploadCourseDocx(courseId, file);
  }

  sauvegarderPptx(courseId: string, file: File): Observable<Course> {
    return this.api.uploadCoursePptx(courseId, file);
  }

  sauvegarderXlsx(courseId: string, file: File): Observable<Course> {
    return this.api.uploadCourseXlsx(courseId, file);
  }

  sauvegarderDocument(
    courseId: string,
    file: File,
    sourceModules: CourseModuleCreate[],
  ): Observable<CourseDocument> {
    return this.api.uploadCourseDocument(courseId, file, sourceModules);
  }

  supprimerDocumentCours(courseId: string, documentId: string): Observable<{ message: string }> {
    return this.api.deleteCourseDocument(courseId, documentId);
  }

  chargerDocx(courseId: string): Observable<Blob> {
    return this.api.getCourseDocx(courseId);
  }

  chargerPptx(courseId: string): Observable<Blob> {
    return this.api.getCoursePptx(courseId);
  }

  chargerXlsx(courseId: string): Observable<Blob> {
    return this.api.getCourseXlsx(courseId);
  }

  chargerDocument(courseId: string, documentId: string): Observable<Blob> {
    return this.api.getCourseDocument(courseId, documentId);
  }

  private aplatir(lecons: Lesson[]): Lesson[] {
    return lecons.flatMap((lecon) => [lecon, ...this.aplatir(lecon.sous_chapitres ?? [])]);
  }
}
