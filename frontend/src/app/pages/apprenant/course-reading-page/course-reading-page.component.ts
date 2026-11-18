import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, take } from 'rxjs';

import { ApiService, Course } from '../../../services/api/api.services';
import { CourseDocumentReaderComponent } from '../course-document-reader/course-document-reader.component';

@Component({
  selector: 'app-course-reading-page',
  standalone: true,
  imports: [CommonModule, CourseDocumentReaderComponent],
  templateUrl: './course-reading-page.component.html',
  styleUrl: './course-reading-page.component.css',
})
export class CourseReadingPageComponent implements OnInit {
  course: Course | null = null;
  chargement = true;
  erreur = '';
  erreurSuivi = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const courseId = this.route.snapshot.paramMap.get('courseId');
    if (!courseId) {
      void this.router.navigate(['/apprenant']);
      return;
    }

    this.api
      .getCourse(courseId)
      .pipe(
        take(1),
        finalize(() => {
          this.chargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (course) => {
          this.course = course;
          this.api
            .recordCourseConsultation(course.id)
            .pipe(take(1))
            .subscribe({
              error: (error) => {
                this.erreurSuivi =
                  error.error?.detail ?? 'La consultation du cours n’a pas pu être enregistrée.';
                this.cdr.markForCheck();
              },
            });
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ??
            'Impossible de charger ce cours. Vérifiez vos accès puis réessayez.';
          this.cdr.markForCheck();
        },
      });
  }

  retourAuxCours(): void {
    void this.router.navigate(['/apprenant']);
  }
}
