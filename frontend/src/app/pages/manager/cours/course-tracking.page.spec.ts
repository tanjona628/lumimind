import '@angular/compiler';
import { describe, expect, it } from 'vitest';

import type {
  ApiService,
  CourseQuizQuestionFailure,
} from '../../../services/api/api.services';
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
});
