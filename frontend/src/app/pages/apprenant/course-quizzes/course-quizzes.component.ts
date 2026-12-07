import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { finalize, take, timeout } from 'rxjs';

import { ApiService, Quiz } from '../../../services/api/api.services';

@Component({
  selector: 'app-course-quizzes',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './course-quizzes.component.html',
})
export class CourseQuizzesComponent implements OnChanges {
  @Input({ required: true }) courseId!: string;
  @Input() ouvrirUniqueAutomatiquement = false;
  @Output() quizSelectionne = new EventEmitter<Quiz>();
  @Output() fermer = new EventEmitter<void>();

  quizs: Quiz[] = [];
  chargement = false;
  erreur = '';

  constructor(
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['courseId'] && this.courseId) this.chargerQuizs();
  }

  @HostListener('window:focus')
  actualiserAuRetourDansLaFenetre(): void {
    if (this.courseId && !this.chargement) this.chargerQuizs();
  }

  quizDisponible(quiz: Quiz): boolean {
    const now = Date.now();
    const start = quiz.settings?.availableFrom;
    const end = quiz.settings?.availableUntil;
    return (!start || Date.parse(start) <= now) && (!end || Date.parse(end) >= now);
  }

  quizDejaPasse(quiz: Quiz): boolean {
    return (quiz.settings?.attemptsUsed ?? 0) >= (quiz.settings?.attemptsAllowed ?? 1);
  }

  libelleActionQuiz(quiz: Quiz): string {
    return this.quizDejaPasse(quiz) ? 'QCM passé' : 'Commencer';
  }

  chargerQuizs(): void {
    this.chargement = true;
    this.erreur = '';
    this.api
      .getPublishedQuizzes()
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => {
          this.chargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (quizs) => {
          this.quizs = quizs.filter(
            (quiz) => (quiz.cours_id ?? quiz.settings?.courseId ?? '') === this.courseId,
          );
          if (
            this.ouvrirUniqueAutomatiquement &&
            this.quizs.length === 1 &&
            !this.quizDejaPasse(this.quizs[0]) &&
            this.quizDisponible(this.quizs[0])
          ) {
            this.quizSelectionne.emit(this.quizs[0]);
          }
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ??
            (error.name === 'TimeoutError'
              ? 'Le chargement des QCM prend trop de temps.'
              : 'Impossible de charger les QCM des consignes.');
          this.cdr.markForCheck();
        },
      });
  }
}
