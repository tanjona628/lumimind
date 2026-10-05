import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/env.dev';
import { Course, CourseCreate, Lesson, LessonCreate } from '../models/cours.model';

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

  createCourse(course: CourseCreate): Observable<Course> {
    return this.http.post<Course>(this.base, course);
  }

  updateCourse(courseId: string, course: Partial<Course>): Observable<Course> {
    return this.http.put<Course>(`${this.base}/${courseId}`, course);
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
