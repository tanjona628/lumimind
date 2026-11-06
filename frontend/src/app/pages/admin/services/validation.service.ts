import { Injectable, inject } from '@angular/core';
import { signal, computed } from '@angular/core';
import { Observable, forkJoin, timeout, finalize } from 'rxjs';

import {
  ApiService,
  Course,
  EvaluationTestRecord,
  Quiz,
  SurveyRecord,
} from '../../../services/api/api.services';
import { ValidationItem } from '../models/admin.models';

/** Service de chargement et validation des contenus en attente. */
@Injectable({ providedIn: 'root' })
export class ValidationService {
  private readonly api = inject(ApiService);

  readonly chargement = signal(false);
  readonly erreur = signal('');
  readonly actionEnCours = signal(false);
  readonly validations = signal<ValidationItem[]>([]);

  /** Charge tous les contenus en attente de validation (SOUMIS_N1). */
  chargerItems(): void {
    this.chargement.set(true);
    this.erreur.set('');

    forkJoin({
      courses: this.api.getCourses(),
      quizzes: this.api.getQuizzes(),
      surveys: this.api.getSurveys(),
      tests: this.api.getTests(),
    }).pipe(
      timeout({ first: 15_000 }),
      finalize(() => this.chargement.set(false)),
    ).subscribe({
      next: ({ courses, quizzes, surveys, tests }) => {
        const courseItems = courses
          .filter((c) => c.statut === 'SOUMIS_N1')
          .map((c) => this.toItem(c, 'cours'));
        const quizItems = quizzes
          .filter((q) => q.statut === 'SOUMIS_N1')
          .map((q) => this.toItem(q, 'quiz'));
        const surveyItems = surveys
          .filter((s) => s.statut === 'SOUMIS_N1')
          .map((s) => this.toItem(s, 'sondage'));
        const testItems = tests
          .filter((test) => test.statut === 'SOUMIS_N1')
          .map((test) => this.toItem(test, 'test'));

        this.validations.set([...courseItems, ...quizItems, ...surveyItems, ...testItems]);
      },
      error: (error) => this.gererErreur(error),
    });
  }

  /** Filtre selon le sous-menu actif. */
  filtrerItems(sousMenuActif: 'Cours' | 'Quiz' | 'Tests & Sondages'): ValidationItem[] {
    return this.validations().filter((item) => {
      if (sousMenuActif === 'Cours') return item.type === 'cours';
      if (sousMenuActif === 'Quiz') return item.type === 'quiz';
      return item.type === 'sondage' || item.type === 'test';
    });
  }

  /** Valide un élément selon son type. */
  validerItem(
    item: ValidationItem,
    onSuccess: () => void,
  ): void {
    this.actionEnCours.set(true);
    this.erreur.set('');

    const traiterErreur = (error: { error?: { detail?: string } }) => {
      this.erreur.set(error.error?.detail ?? 'Impossible de valider ce contenu.');
      this.actionEnCours.set(false);
    };

    if (item.type === 'cours') {
      this.api.validateCourse(item.id).subscribe({
        next: () => {
          this.validations.update((v) => v.filter((e) => e.id !== item.id));
          onSuccess();
          this.actionEnCours.set(false);
        },
        error: traiterErreur,
      });
      return;
    }

    if (item.type === 'quiz') {
      this.api.validateQuiz(item.id).subscribe({
        next: () => {
          this.validations.update((v) => v.filter((e) => e.id !== item.id));
          onSuccess();
          this.actionEnCours.set(false);
        },
        error: traiterErreur,
      });
      return;
    }

    if (item.type === 'test') {
      this.api.validateTest(item.id).subscribe({
        next: () => {
          this.validations.update((v) => v.filter((e) => e.id !== item.id));
          onSuccess();
          this.actionEnCours.set(false);
        },
        error: traiterErreur,
      });
      return;
    }

    this.api.validateSurvey(item.id).subscribe({
      next: () => {
        this.validations.update((v) => v.filter((e) => e.id !== item.id));
        onSuccess();
        this.actionEnCours.set(false);
      },
      error: traiterErreur,
    });
  }

  demanderCorrection(
    item: ValidationItem,
    commentaire: string,
    onSuccess: () => void,
  ): void {
    this.actionEnCours.set(true);
    this.erreur.set('');
    const request: Observable<unknown> | null = item.type === 'sondage'
      ? this.api.requestSurveyCorrection(item.id, commentaire)
      : item.type === 'cours'
        ? this.api.requestCourseCorrection(item.id, commentaire)
        : null;
    if (!request) {
      this.erreur.set('La demande de correction n’est pas disponible pour ce contenu.');
      this.actionEnCours.set(false);
      return;
    }

    request.subscribe({
      next: () => {
        this.validations.update((items) => items.filter((entry) => entry.id !== item.id));
        onSuccess();
        this.actionEnCours.set(false);
      },
      error: (error) => {
        this.erreur.set(
          error.error?.detail ?? 'Impossible de demander une correction pour ce contenu.',
        );
        this.actionEnCours.set(false);
      },
    });
  }

  private toItem(
    item: Course | Quiz | SurveyRecord | EvaluationTestRecord,
    type: ValidationItem['type'],
  ): ValidationItem {
    const settings = (item as Quiz | SurveyRecord).settings ?? {};
    const titre = 'titre' in item ? item.titre : (settings.title ?? '');
    const description = 'description' in item && item.description
      ? item.description
      : (settings.description ?? '');
    const statut = item.statut;
    const creeLe = 'cree_le' in item && item.cree_le
      ? item.cree_le
      : 'mis_a_jour_le' in item && item.mis_a_jour_le
        ? item.mis_a_jour_le
        : '';

    return {
      id: item.id,
      type,
      titre,
      description,
      statut,
      creeLe,
      ...(type === 'cours' ? { cours: item as Course } : {}),
      ...(type === 'quiz' ? { quiz: item as Quiz } : {}),
      ...(type === 'sondage' ? { sondage: item as SurveyRecord } : {}),
      ...(type === 'test' ? { test: item as EvaluationTestRecord } : {}),
    };
  }

  private gererErreur(error: { error?: { detail?: string }; name?: string; status?: number }): void {
    if (error.name === 'TimeoutError') {
      this.erreur.set('Le chargement a pris trop de temps. Réessayez.');
    } else if (error.status === 401 || error.status === 403) {
      this.erreur.set('Session expirée. Reconnectez-vous.');
    } else {
      this.erreur.set(error.error?.detail ?? 'Impossible de charger les contenus en attente.');
    }
    this.chargement.set(false);
  }
}
