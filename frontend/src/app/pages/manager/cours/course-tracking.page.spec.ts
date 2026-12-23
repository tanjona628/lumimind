import '@angular/compiler';
import type { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type {
  ApiService,
  CourseQuizPendingParticipant,
  CourseQuizQuestionFailure,
  CourseQuizTrackingRow,
  QuizPublicationCycleTracking,
} from '../../../services/api/api.services';
import type { CourseDetailExportService } from './course-detail-export.service';
import { CourseTrackingPage } from './course-tracking.page';

describe('CourseTrackingPage', () => {
  const createComponent = () =>
    new CourseTrackingPage({} as unknown as ApiService);

  const question = (tauxEchec: number, totalParticipants = 100): CourseQuizQuestionFailure => ({
    id: `question-${tauxEchec}`,
    enonce: 'Question test',
    echecs: Math.round((tauxEchec * totalParticipants) / 100),
    total_participants: totalParticipants,
    taux_echec: tauxEchec,
    apprenants_en_echec: [],
  });

  it('uses the requested colors at each failure-rate threshold', () => {
    const component = createComponent();

    expect(component.questionFailureSeverity(question(0))).toBe('green');
    expect(component.questionFailureSeverity(question(50))).toBe('yellow');
    expect(component.questionFailureSeverity(question(50.1))).toBe('orange');
    expect(component.questionFailureSeverity(question(75))).toBe('orange');
    expect(component.questionFailureSeverity(question(75.1))).toBe('red');
    expect(component.questionFailureSeverity(question(0, 0))).toBe('neutral');
  });

  it('toggles the failed-participant list for one question at a time', () => {
    const component = createComponent();
    const failedQuestion = question(100, 1);
    component.questionFailures.set([failedQuestion]);

    component.toggleFailedParticipants(failedQuestion.id);
    expect(component.failedParticipantsQuestionId()).toBe(failedQuestion.id);
    expect(component.failedParticipantsQuestion()).toBe(failedQuestion);

    component.toggleFailedParticipants('question-2');
    expect(component.failedParticipantsQuestionId()).toBe('question-2');

    component.closeFailedParticipants();
    expect(component.failedParticipantsQuestionId()).toBeNull();
    expect(component.failedParticipantsQuestion()).toBeNull();
  });

  it('loads the learners who have not completed the selected quiz', () => {
    const participants: CourseQuizPendingParticipant[] = [
      { matricule: 'MAT-02', nom_complet: 'Learner Waiting' },
    ];
    const getCourseQuizPendingParticipants = vi.fn(() => of(participants));
    const component = new CourseTrackingPage({
      getCourseQuizPendingParticipants,
    } as unknown as ApiService);
    component.courseId = 'course-1';
    const quiz: CourseQuizTrackingRow = {
      quiz_id: 'quiz-1',
      titre: 'QCM test',
      nombre_questions: 2,
      nombre_apprenants: 2,
      participation: 1,
      en_attente: 1,
      note_min: 5,
      note_max: 10,
      note_moyenne: 7.5,
    };

    component.openPendingParticipants(quiz);

    expect(getCourseQuizPendingParticipants).toHaveBeenCalledWith(
      'course-1',
      'quiz-1',
      undefined,
    );
    expect(component.pendingQuiz()).toBe(quiz);
    expect(component.pendingParticipants()).toEqual(participants);
    expect(component.pendingParticipantsLoading()).toBe(false);
  });

  it('loads publication cycles and opens participants for the selected cycle', () => {
    const cycle: QuizPublicationCycleTracking = {
      id: 'cycle-2',
      numero: 2,
      titre: 'QCM publié',
      nombre_questions: 3,
      publie_le: '2026-12-10T09:00:00Z',
      depublie_le: null,
      historique_incomplet: false,
      nombre_apprenants: 2,
      participation: 1,
      en_attente: 1,
      note_min: 12,
      note_max: 12,
      note_moyenne: 12,
    };
    const quiz: CourseQuizTrackingRow = {
      quiz_id: 'quiz-1',
      titre: 'QCM test',
      nombre_questions: 2,
      nombre_apprenants: 2,
      participation: 1,
      en_attente: 1,
      note_min: 12,
      note_max: 12,
      note_moyenne: 12,
    };
    const getCourseQuizPublicationCycles = vi.fn(() => of([cycle]));
    const getCourseQuizTrackingParticipants = vi.fn(() => of([]));
    const component = new CourseTrackingPage({
      getCourseQuizPublicationCycles,
      getCourseQuizTrackingParticipants,
    } as unknown as ApiService);
    component.courseId = 'course-1';

    component.openPublicationHistory(quiz);
    expect(getCourseQuizPublicationCycles).toHaveBeenCalledWith('course-1', 'quiz-1');
    expect(component.publicationCycles()).toEqual([cycle]);

    component.openCycleParticipants(cycle);
    expect(getCourseQuizTrackingParticipants).toHaveBeenCalledWith(
      'course-1',
      'quiz-1',
      cycle.id,
    );
    expect(component.selectedCycle()).toBe(cycle);
    expect(component.participants()).toEqual([]);
  });

  it('uses the publication cycle threshold in the detailed export', () => {
    const cycle: QuizPublicationCycleTracking = {
      id: 'cycle-14',
      numero: 1,
      titre: 'QCM publié',
      nombre_questions: 2,
      publie_le: '2026-12-10T09:00:00Z',
      depublie_le: null,
      historique_incomplet: false,
      nombre_apprenants: 2,
      participation: 1,
      en_attente: 1,
      note_min: 12,
      note_max: 12,
      note_moyenne: 12,
      settings: { maxScore: 20, passingScore: 14, passingGrade: 70 },
    };
    const exportDetail = vi.fn(() => of(undefined));
    const api = {
      getCourse: vi.fn(() => of({ processus_label: 'Production' })),
    } as unknown as ApiService;
    const exportService = { export: exportDetail } as unknown as CourseDetailExportService;
    const component = new CourseTrackingPage(api, exportService, {} as HttpClient);
    component.courseId = 'course-1';
    component.courseTitle = 'Cours test';
    component.historyQuiz.set({
      quiz_id: 'quiz-1',
      titre: 'QCM test',
      nombre_questions: 2,
      nombre_apprenants: 2,
      participation: 1,
      en_attente: 1,
      note_min: 12,
      note_max: 12,
      note_moyenne: 12,
    });

    component.exporterCycle(cycle);

    expect(exportDetail).toHaveBeenCalledWith(
      { id: 'course-1', titre: 'Cours test', processusLabel: 'Production' },
      expect.objectContaining({
        settings: { maxScore: 20, passingScore: 14, passingGrade: 70 },
      }),
      cycle.id,
    );
  });

  it('marks a publication cycle finished when all assigned learners have participated', () => {
    const component = createComponent();
    const cycle: QuizPublicationCycleTracking = {
      id: 'cycle-1',
      numero: 1,
      titre: 'QCM publié',
      nombre_questions: 3,
      publie_le: '2026-12-10T09:00:00Z',
      depublie_le: null,
      historique_incomplet: false,
      nombre_apprenants: 2,
      participation: 2,
      en_attente: 0,
      note_min: 12,
      note_max: 18,
      note_moyenne: 15,
    };

    expect(component.cyclePublicationTermine(cycle)).toBe(true);
    expect(
      component.cyclePublicationTermine({
        ...cycle,
        participation: 1,
        en_attente: 1,
      }),
    ).toBe(false);
    expect(
      component.cyclePublicationTermine({
        ...cycle,
        nombre_apprenants: 0,
        participation: 0,
        historique_incomplet: true,
      }),
    ).toBe(false);
    expect(
      component.cyclePublicationTermine({
        ...cycle,
        participation: 1,
        en_attente: 1,
        depublie_le: '2026-12-11T09:00:00Z',
      }),
    ).toBe(true);
  });
});
