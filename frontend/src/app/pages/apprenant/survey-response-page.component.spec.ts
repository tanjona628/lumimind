import { ChangeDetectorRef } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  ApiService,
  PublishedSurveySummary,
  SurveyQuestionnaireResponse,
} from '../../services/api/api.services';
import { SurveyParticipantComponent } from './survey-participant.component';
import { SurveyResponsePageComponent } from './survey-response-page.component';

describe('learner survey navigation', () => {
  it('opens a selected survey on its dedicated route', () => {
    const navigate = vi.fn();
    const component = new SurveyParticipantComponent(
      {} as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      { navigate } as never,
    );
    const survey = { id: 'survey-1' } as PublishedSurveySummary;

    component.ouvrirQuestionnaire(survey);

    expect(navigate).toHaveBeenCalledWith(['/apprenant/sondages', 'survey-1']);
  });

  it('loads the questionnaire by route id and returns to the survey list', () => {
    const questionnaire = {
      survey: {
        id: 'survey-1',
        settings: {
          title: 'Retour sur la formation',
          description: '',
          category: 'Sécurité',
          oneResponsePerParticipant: true,
        },
        questions: [],
        groups: [],
      },
      completed: false,
      answers: null,
    } as unknown as SurveyQuestionnaireResponse;
    const getSurveyQuestionnaire = vi.fn(() => of(questionnaire));
    const navigate = vi.fn();
    const component = new SurveyResponsePageComponent(
      { snapshot: { paramMap: { get: () => 'survey-1' } } } as never,
      { navigate } as never,
      { getSurveyQuestionnaire } as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );

    component.ngOnInit();
    expect(getSurveyQuestionnaire).toHaveBeenCalledWith('survey-1');
    expect(component.questionnaire).toBe(questionnaire);
    expect(component.groupes[0].titre).toBe('Questionnaire');
    expect(component.sondageCommence).toBe(false);
    component.commencerSondage();
    expect(component.sondageCommence).toBe(true);

    component.retourAuxSondages();
    expect(navigate).toHaveBeenCalledWith(['/apprenant'], {
      state: { menuActif: 'Sondages' },
    });
  });
});
