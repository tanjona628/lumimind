import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';
import {
  Course,
  CourseCreate,
  CourseDocument,
  CourseDocumentFormat,
  CourseModuleCreate,
  CourseUpdate,
  Lesson,
  LessonCreate,
} from '../models/cours.model';

export interface DocxPreviewLesson {
  code: string;
  titre: string;
  complete: boolean;
  contenu: string;
  pagePdf?: number;
  sousChapitres: DocxPreviewLesson[];
}

export interface DocxPreviewModule {
  code: string;
  titre: string;
  pagePdf?: number;
  lecons: DocxPreviewLesson[];
}

export interface DocxPreview {
  modules: DocxPreviewModule[];
  estimated_page_count: number;
  page_number_source:
    | 'table_of_contents'
    | 'page_breaks'
    | 'mixed'
    | 'document_properties'
    | 'content_estimate'
    | 'unavailable';
  mode: 'headings' | 'pages' | 'text';
}

export interface CoursePdfVisualCandidate {
  id: string;
  type: 'tableau' | 'figure';
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  image_base64: string;
  contenu_html?: string;
  texte: string;
  legende: string;
  origine: 'tableau' | 'tableau_non_structure' | 'dessin' | 'image';
  score_structure: number | null;
}

@Injectable({ providedIn: 'root' })
export class CoursApiService {
  private readonly base = `${environment.apiUrl}/courses`;

  constructor(private readonly http: HttpClient) {}

  getCourses(skip = 0, limit = 100): Observable<Course[]> {
    return this.http.get<Course[]>(this.base, { params: { skip, limit } });
  }

  getMyCourses(skip = 0, limit = 100): Observable<Course[]> {
    return this.http.get<Course[]>(`${this.base}/my-courses`, { params: { skip, limit } });
  }

  getCourse(courseId: string): Observable<Course> {
    return this.http.get<Course>(`${this.base}/${courseId}`);
  }

  getCoursePdf(courseId: string): Observable<Blob> {
    return this.http.get(`${this.base}/${courseId}/pdf`, { responseType: 'blob' });
  }

  getCourseDocument(courseId: string, documentId: string): Observable<Blob> {
    return this.http.get(`${this.base}/${courseId}/documents/${documentId}`, {
      responseType: 'blob',
    });
  }

  createCourse(course: CourseCreate): Observable<Course> {
    return this.http.post<Course>(this.base, course);
  }

  updateCourse(courseId: string, course: CourseUpdate): Observable<Course> {
    return this.http.put<Course>(`${this.base}/${courseId}`, course);
  }

  uploadCoursePdf(courseId: string, file: File): Observable<Course> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<Course>(`${this.base}/${courseId}/pdf`, formData);
  }

  uploadCourseDocument(
    courseId: string,
    file: File,
    sourceModules: CourseModuleCreate[],
  ): Observable<CourseDocument> {
    const formData = new FormData();
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (
      extension !== 'pdf' &&
      extension !== 'docx' &&
      extension !== 'pptx' &&
      extension !== 'xlsx'
    ) {
      throw new Error('Format de document non pris en charge.');
    }
    const format: CourseDocumentFormat = extension;
    formData.append('file', file, file.name);
    formData.append('document_format', format);
    formData.append('source_modules_json', JSON.stringify(sourceModules));
    return this.http.post<CourseDocument>(`${this.base}/${courseId}/documents`, formData);
  }

  extractCoursePdfCropHtml(
    file: File,
    pageNumber: number,
    zone: { x: number; y: number; largeur: number; hauteur: number },
  ): Observable<{ html: string }> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<{ html: string }>(`${this.base}/pdf/crop-html`, formData, {
      params: {
        page_number: pageNumber,
        x: zone.x,
        y: zone.y,
        width: zone.largeur,
        height: zone.hauteur,
      },
    });
  }

  detectCoursePdfVisualCandidates(
    file: File,
    pageStart: number,
    pageEnd: number,
  ): Observable<{ candidates: CoursePdfVisualCandidate[] }> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<{ candidates: CoursePdfVisualCandidate[] }>(
      `${this.base}/pdf/visual-candidates`,
      formData,
      { params: { page_start: pageStart, page_end: pageEnd } },
    );
  }

  extractCoursePdfPageHtml(file: File, pageNumber: number): Observable<{ html: string }> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<{ html: string }>(`${this.base}/pdf/page-text-html`, formData, {
      params: { page_number: pageNumber },
    });
  }

  extractCoursePdfPagesHtml(
    file: File,
    pageNumbers: number[],
  ): Observable<{ pages: Array<{ numero: number; html: string }> }> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    const params = new HttpParams({
      fromObject: { page_numbers: pageNumbers.map(String) },
    });
    return this.http.post<{ pages: Array<{ numero: number; html: string }> }>(
      `${this.base}/pdf/selected-pages-text-html`,
      formData,
      { params },
    );
  }

  previewCourseDocx(file: File): Observable<DocxPreview> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<DocxPreview>(`${this.base}/docx/previews`, formData);
  }

  uploadCourseDocx(courseId: string, file: File): Observable<Course> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<Course>(`${this.base}/${courseId}/docx`, formData);
  }

  uploadCoursePptx(courseId: string, file: File): Observable<Course> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<Course>(`${this.base}/${courseId}/pptx`, formData);
  }

  uploadCourseXlsx(courseId: string, file: File): Observable<Course> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<Course>(`${this.base}/${courseId}/xlsx`, formData);
  }

  deleteCourseDocument(courseId: string, documentId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.base}/${courseId}/documents/${documentId}`,
    );
  }

  getCourseDocx(courseId: string): Observable<Blob> {
    return this.http.get(`${this.base}/${courseId}/docx`, { responseType: 'blob' });
  }

  getCoursePptx(courseId: string): Observable<Blob> {
    return this.http.get(`${this.base}/${courseId}/pptx`, { responseType: 'blob' });
  }

  getCourseXlsx(courseId: string): Observable<Blob> {
    return this.http.get(`${this.base}/${courseId}/xlsx`, { responseType: 'blob' });
  }

  deleteCourse(courseId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.base}/${courseId}`);
  }

  getLessons(courseId: string): Observable<Lesson[]> {
    return this.http.get<Lesson[]>(`${this.base}/${courseId}/lessons`);
  }

  addLesson(courseId: string, lesson: LessonCreate): Observable<Lesson> {
    return this.http.post<Lesson>(`${this.base}/${courseId}/lessons`, lesson);
  }

  updateLesson(courseId: string, lessonId: string, lesson: Partial<Lesson>): Observable<Lesson> {
    return this.http.put<Lesson>(`${this.base}/${courseId}/lessons/${lessonId}`, lesson);
  }

  deleteLesson(courseId: string, lessonId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.base}/${courseId}/lessons/${lessonId}`);
  }
}
