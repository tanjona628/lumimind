import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, signal } from '@angular/core';
import { Subscription, finalize, switchMap, take, timeout } from 'rxjs';

import {
  ApiService,
  CourseQuizPendingParticipant,
  CourseQuizQuestionFailure,
  CourseQuizTrackingParticipant,
  CourseQuizTrackingRow,
  QuizPublicationCycleTracking,
} from '../../../services/api/api.services';
import { CourseDetailExportService } from './course-detail-export.service';
import type {
  CourseDetailExportCourse,
  CourseDetailExportQuiz,
} from './course-detail-export.service';

@Component({
  selector: 'app-manager-course-tracking',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './course-tracking.page.html',
})
export class CourseTrackingPage implements OnInit, OnDestroy {
  @Input() courseId = '';
  @Input() courseTitle = '';
  @Output() back = new EventEmitter<void>();

  readonly quizzes = signal<CourseQuizTrackingRow[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly selectedQuiz = signal<CourseQuizTrackingRow | null>(null);
  readonly participants = signal<CourseQuizTrackingParticipant[]>([]);
  readonly participantsLoading = signal(false);
  readonly participantsError = signal('');
  readonly selectedParticipant = signal<CourseQuizTrackingParticipant | null>(null);
  readonly pendingQuiz = signal<CourseQuizTrackingRow | null>(null);
  readonly pendingParticipants = signal<CourseQuizPendingParticipant[]>([]);
  readonly pendingParticipantsLoading = signal(false);
  readonly pendingParticipantsError = signal('');
  readonly questionFailuresQuiz = signal<CourseQuizTrackingRow | null>(null);
  readonly questionFailures = signal<CourseQuizQuestionFailure[]>([]);
  readonly questionFailuresLoading = signal(false);
  readonly questionFailuresError = signal('');
  readonly failedParticipantsQuestionId = signal<string | null>(null);
  readonly historyQuiz = signal<CourseQuizTrackingRow | null>(null);
  readonly publicationCycles = signal<QuizPublicationCycleTracking[]>([]);
  readonly publicationCyclesLoading = signal(false);
  readonly publicationCyclesError = signal('');
  readonly selectedCycle = signal<QuizPublicationCycleTracking | null>(null);
  readonly exportDetailCycleId = signal<string | null>(null);
  readonly exportDetailError = signal('');

  private participantsRequest: Subscription | null = null;
  private pendingParticipantsRequest: Subscription | null = null;
  private questionFailuresRequest: Subscription | null = null;
  private publicationCyclesRequest: Subscription | null = null;

  constructor(
    private readonly api: ApiService,
    private readonly courseDetailExport: CourseDetailExportService,
    private readonly http: HttpClient,
  ) {}

  ngOnInit(): void {
    this.loadTracking();
  }

  ngOnDestroy(): void {
    this.participantsRequest?.unsubscribe();
    this.pendingParticipantsRequest?.unsubscribe();
    this.questionFailuresRequest?.unsubscribe();
    this.publicationCyclesRequest?.unsubscribe();
  }

  loadTracking(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .getCourseQuizTracking(this.courseId)
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (quizzes) => this.quizzes.set(quizzes),
        error: (error: unknown) =>
        this.error.set(this.errorMessage(error, 'Impossible de charger le suivi des QCM.')),
      });
  }

  openPublicationHistory(quiz: CourseQuizTrackingRow): void {
    this.publicationCyclesRequest?.unsubscribe();
    this.historyQuiz.set(quiz);
    this.publicationCycles.set([]);
    this.publicationCyclesError.set('');
    this.publicationCyclesLoading.set(true);
    this.publicationCyclesRequest = this.api
      .getCourseQuizPublicationCycles(this.courseId, quiz.quiz_id)
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => this.publicationCyclesLoading.set(false)),
      )
      .subscribe({
        next: (cycles) => this.publicationCycles.set(cycles),
        error: (error: unknown) =>
          this.publicationCyclesError.set(
            this.errorMessage(error, 'Impossible de charger l’historique des publications.'),
          ),
      });
  }

  exporterCycle(cycle: QuizPublicationCycleTracking): void {
    const quiz = this.historyQuiz();
    if (!quiz || this.exportDetailCycleId()) return;
    this.exportDetailCycleId.set(cycle.id);
    this.exportDetailError.set('');

    this.api
      .getCourse(this.courseId)
      .pipe(
        take(1),
        switchMap((course) => {
          const coursCatalogue: CourseDetailExportCourse = {
            id: this.courseId,
            titre: this.courseTitle,
            processusLabel: course.processus_label ?? '',
          };
          const quizObj: CourseDetailExportQuiz = {
            id: quiz.quiz_id,
            titre: quiz.titre,
            questions: Array.from({ length: quiz.nombre_questions }, (_, i) => ({
              id: `q-${i}`,
              enonce: '',
              type_question: 'SINGLE_CHOICE',
              propositions: [],
              points: 1,
            })),
            settings: cycle.settings ?? {},
          };
          return this.courseDetailExport.export(coursCatalogue, quizObj, cycle.id);
        }),
        finalize(() => this.exportDetailCycleId.set(null)),
      )
      .subscribe({
        error: (error: unknown) => {
          this.exportDetailError.set(
            error instanceof Error ? error.message : 'Impossible d’exporter les résultats détaillés.',
          );
        },
      });
  }

  cyclePublicationTermine(cycle: QuizPublicationCycleTracking): boolean {
    return (
      cycle.depublie_le !== null ||
      (cycle.nombre_apprenants > 0 && cycle.participation >= cycle.nombre_apprenants)
    );
  }

  closePublicationHistory(): void {
    this.publicationCyclesRequest?.unsubscribe();
    this.publicationCyclesRequest = null;
    this.historyQuiz.set(null);
    this.publicationCycles.set([]);
    this.publicationCyclesError.set('');
  }

  openCycleParticipants(cycle: QuizPublicationCycleTracking): void {
    const quiz = this.historyQuiz();
    if (!quiz) return;
    this.closePublicationHistory();
    this.openParticipants(quiz, cycle.id, cycle);
  }

  openCyclePendingParticipants(cycle: QuizPublicationCycleTracking): void {
    const quiz = this.historyQuiz();
    if (!quiz) return;
    this.closePublicationHistory();
    this.openPendingParticipants(quiz, cycle.id, cycle);
  }

  openCycleQuestionFailures(cycle: QuizPublicationCycleTracking): void {
    const quiz = this.historyQuiz();
    if (!quiz) return;
    this.closePublicationHistory();
    this.openQuestionFailures(quiz, cycle.id, cycle);
  }

  openParticipants(
    quiz: CourseQuizTrackingRow,
    cycleId?: string,
    cycle: QuizPublicationCycleTracking | null = null,
  ): void {
    this.participantsRequest?.unsubscribe();
    this.selectedQuiz.set(quiz);
    this.selectedCycle.set(cycle);
    this.participants.set([]);
    this.participantsError.set('');
    this.participantsLoading.set(true);
    this.selectedParticipant.set(null);
    this.participantsRequest = this.api
      .getCourseQuizTrackingParticipants(this.courseId, quiz.quiz_id, cycleId)
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => this.participantsLoading.set(false)),
      )
      .subscribe({
        next: (participants) => this.participants.set(participants),
        error: (error: unknown) =>
          this.participantsError.set(
            this.errorMessage(error, 'Impossible de charger les participants du QCM.'),
          ),
      });
  }

  openPendingParticipants(
    quiz: CourseQuizTrackingRow,
    cycleId?: string,
    cycle: QuizPublicationCycleTracking | null = null,
  ): void {
    this.pendingParticipantsRequest?.unsubscribe();
    this.pendingQuiz.set(quiz);
    this.selectedCycle.set(cycle);
    this.pendingParticipants.set([]);
    this.pendingParticipantsError.set('');
    this.pendingParticipantsLoading.set(true);
    this.pendingParticipantsRequest = this.api
      .getCourseQuizPendingParticipants(this.courseId, quiz.quiz_id, cycleId)
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => this.pendingParticipantsLoading.set(false)),
      )
      .subscribe({
        next: (participants) => this.pendingParticipants.set(participants),
        error: (error: unknown) =>
          this.pendingParticipantsError.set(
            this.errorMessage(error, 'Impossible de charger les apprenants en attente.'),
          ),
      });
  }

  closePendingParticipants(): void {
    this.pendingParticipantsRequest?.unsubscribe();
    this.pendingParticipantsRequest = null;
    this.pendingQuiz.set(null);
    this.selectedCycle.set(null);
  }

  openQuestionFailures(
    quiz: CourseQuizTrackingRow,
    cycleId?: string,
    cycle: QuizPublicationCycleTracking | null = null,
  ): void {
    this.questionFailuresRequest?.unsubscribe();
    this.questionFailuresQuiz.set(quiz);
    this.selectedCycle.set(cycle);
    this.questionFailures.set([]);
    this.failedParticipantsQuestionId.set(null);
    this.questionFailuresError.set('');
    this.questionFailuresLoading.set(true);
    this.questionFailuresRequest = this.api
      .getCourseQuizQuestionFailures(this.courseId, quiz.quiz_id, cycleId)
      .pipe(
        timeout({ first: 20_000 }),
        take(1),
        finalize(() => this.questionFailuresLoading.set(false)),
      )
      .subscribe({
        next: (questions) => this.questionFailures.set(questions),
        error: (error: unknown) =>
          this.questionFailuresError.set(
            this.errorMessage(error, 'Impossible de charger les résultats par question.'),
          ),
      });
  }

  closeQuestionFailures(): void {
    this.questionFailuresRequest?.unsubscribe();
    this.questionFailuresRequest = null;
    this.questionFailuresQuiz.set(null);
    this.failedParticipantsQuestionId.set(null);
    this.selectedCycle.set(null);
  }

  toggleFailedParticipants(questionId: string): void {
    this.failedParticipantsQuestionId.update((current) =>
      current === questionId ? null : questionId,
    );
  }

  failedParticipantsQuestion(): CourseQuizQuestionFailure | null {
    const questionId = this.failedParticipantsQuestionId();
    return this.questionFailures().find((question) => question.id === questionId) ?? null;
  }

  closeFailedParticipants(): void {
    this.failedParticipantsQuestionId.set(null);
  }

  questionFailureSeverity(
    question: CourseQuizQuestionFailure,
  ): 'neutral' | 'green' | 'yellow' | 'orange' | 'red' {
    if (question.total_participants === 0) return 'neutral';
    if (question.taux_echec === 0) return 'green';
    if (question.taux_echec > 75) return 'red';
    if (question.taux_echec > 50) return 'orange';
    return 'yellow';
  }

  questionFailureBarColor(question: CourseQuizQuestionFailure): string {
    switch (this.questionFailureSeverity(question)) {
      case 'green':
        return '#238a50';
      case 'yellow':
        return '#e6c229';
      case 'orange':
        return '#f28c28';
      case 'red':
        return '#c34438';
      default:
        return '#aeb9b1';
    }
  }

  questionFailureTrackColor(question: CourseQuizQuestionFailure): string {
    switch (this.questionFailureSeverity(question)) {
      case 'green':
        return '#d5ebdc';
      case 'yellow':
        return '#f8f0c7';
      case 'orange':
        return '#fde8d3';
      case 'red':
        return '#f0d8d5';
      default:
        return '#e8ece8';
    }
  }

  isMostFailedQuestion(question: CourseQuizQuestionFailure): boolean {
    const highestFailureCount = Math.max(
      0,
      ...this.questionFailures().map((item) => item.echecs),
    );
    return highestFailureCount > 0 && question.echecs === highestFailureCount;
  }

  orderedQuestionFailures(): CourseQuizQuestionFailure[] {
    return [...this.questionFailures()].sort(
      (first, second) =>
        second.echecs - first.echecs ||
        second.taux_echec - first.taux_echec,
    );
  }

  closeParticipants(): void {
    this.participantsRequest?.unsubscribe();
    this.participantsRequest = null;
    this.selectedQuiz.set(null);
    this.selectedParticipant.set(null);
    this.selectedCycle.set(null);
  }

  openParticipantQuestions(participant: CourseQuizTrackingParticipant): void {
    this.selectedParticipant.set(participant);
  }

  closeParticipantQuestions(): void {
    this.selectedParticipant.set(null);
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return 'Le chargement prend trop de temps. Vérifiez la connexion puis réessayez.';
    }
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }
    return fallback;
  }
}
