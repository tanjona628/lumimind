import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService, Quiz } from '../../../services/api/api.services';
import { CourseQuizzesComponent } from './course-quizzes.component';

const quizFor = (id: string, courseId: string): Quiz =>
  ({
    id,
    titre: `Quiz ${id}`,
    questions: [],
    niveau: 'FACILE',
    langue: 'fr',
    statut: 'PUBLIE',
    cree_par: 'manager-1',
    cree_le: '2026-10-28T00:00:00Z',
    cours_id: courseId,
  }) as Quiz;

describe('CourseQuizzesComponent', () => {
  it('shows only published quizzes associated with the current course', () => {
    const api = {
      getPublishedQuizzes: vi.fn(() =>
        of([quizFor('quiz-1', 'course-1'), quizFor('quiz-2', 'course-2')]),
      ),
    } as unknown as ApiService;
    const component = new CourseQuizzesComponent(
      api,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.courseId = 'course-1';

    component.ngOnChanges({
      courseId: new SimpleChange(null, 'course-1', true),
    });

    expect(component.quizs.map(({ id }) => id)).toEqual(['quiz-1']);
    expect(component.chargement).toBe(false);
  });

  it('refreshes the published quiz list when the learner returns to the app', () => {
    const getPublishedQuizzes = vi.fn(() => of([quizFor('quiz-1', 'course-1')]));
    const component = new CourseQuizzesComponent(
      { getPublishedQuizzes } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.courseId = 'course-1';

    component.actualiserAuRetourDansLaFenetre();

    expect(getPublishedQuizzes).toHaveBeenCalledOnce();
    expect(component.quizs.map(({ id }) => id)).toEqual(['quiz-1']);
  });

  it('opens the only course quiz directly when automatic opening is enabled', () => {
    const api = {
      getPublishedQuizzes: vi.fn(() => of([quizFor('quiz-1', 'course-1')])),
    } as unknown as ApiService;
    const component = new CourseQuizzesComponent(
      api,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const selected = vi.fn();
    component.courseId = 'course-1';
    component.ouvrirUniqueAutomatiquement = true;
    component.quizSelectionne.subscribe(selected);

    component.ngOnChanges({
      courseId: new SimpleChange(null, 'course-1', true),
    });

    expect(selected).toHaveBeenCalledWith(expect.objectContaining({ id: 'quiz-1' }));
  });

  it('does not automatically reopen the only quiz after its attempts are exhausted', () => {
    const quiz = {
      ...quizFor('quiz-1', 'course-1'),
      settings: { attemptsAllowed: 1, attemptsUsed: 1 },
    } as Quiz;
    const api = {
      getPublishedQuizzes: vi.fn(() => of([quiz])),
    } as unknown as ApiService;
    const component = new CourseQuizzesComponent(
      api,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const selected = vi.fn();
    component.courseId = 'course-1';
    component.ouvrirUniqueAutomatiquement = true;
    component.quizSelectionne.subscribe(selected);

    component.ngOnChanges({
      courseId: new SimpleChange(null, 'course-1', true),
    });

    expect(selected).not.toHaveBeenCalled();
  });

  it('disables the start action after the configured attempts are used', () => {
    const component = new CourseQuizzesComponent(
      { getPublishedQuizzes: vi.fn(() => of([])) } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const quiz = {
      ...quizFor('quiz-1', 'course-1'),
      settings: { attemptsAllowed: 1, attemptsUsed: 1 },
    } as Quiz;

    expect(component.quizDejaPasse(quiz)).toBe(true);
    expect(component.libelleActionQuiz(quiz)).toBe('QCM passé');
  });

  it('keeps the start action available while configured attempts remain', () => {
    const component = new CourseQuizzesComponent(
      { getPublishedQuizzes: vi.fn(() => of([])) } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const quiz = {
      ...quizFor('quiz-1', 'course-1'),
      settings: { attemptsAllowed: 2, attemptsUsed: 1 },
    } as Quiz;

    expect(component.quizDejaPasse(quiz)).toBe(false);
    expect(component.libelleActionQuiz(quiz)).toBe('Commencer');
  });
});
