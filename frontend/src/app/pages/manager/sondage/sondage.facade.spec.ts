import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiService, SurveyRecord } from '../../../services/api/api.services';
import { SondageFacade, SurveyListItem } from './sondage.facade';

describe('SondageFacade', () => {
  let facade: SondageFacade;
  let survey: SurveyRecord;

  beforeEach(() => {
    survey = {
      id: 'survey-1',
      cours_id: null,
      statut: 'PUBLIE',
      commentaire_correction: null,
      cree_par: 'manager-1',
      cree_le: '2026-10-23T00:00:00Z',
      mis_a_jour_le: null,
      schemaVersion: '1.0',
      standard: 'LUMIMIND_ASSESSMENT_V1',
      kind: 'SURVEY',
      settings: {
        title: 'Retour formation',
        description: '',
        category: '',
        language: 'fr',
        access: 'LINK',
        responseMode: 'ANONYMOUS',
        oneResponsePerParticipant: true,
        allowSurveyEditingAfterPublication: false,
        randomizeQuestions: false,
        showProgressBar: true,
        responseLimit: null,
        availableFrom: '',
        availableUntil: '',
        welcomeMessage: '',
        completionMessage: 'Merci.',
      },
      questions: [],
    };
    const api = {
      getSurveys: vi.fn(() => of([survey])),
    };
    facade = new SondageFacade(api as unknown as ApiService);
  });

  it('loads API records as display-ready survey items', () => {
    let items: SurveyListItem[] = [];
    facade.getSurveys().subscribe((surveys) => {
      items = surveys;
    });

    expect(items).toMatchObject([
      {
        id: 'survey-1',
        status: 'Actif',
        payload: { settings: { title: 'Retour formation' } },
      },
    ]);
  });

  it('updates participant-facing messages without republishing the survey', () => {
    const updateSurveyMessages = vi.fn(() => of(survey));
    const api = { updateSurveyMessages };
    const facade = new SondageFacade(api as unknown as ApiService);

    facade
      .updateMessages('survey-1', '<p>Bienvenue.</p>', '<p>Merci.</p>')
      .subscribe();

    expect(updateSurveyMessages).toHaveBeenCalledWith('survey-1', {
      welcomeMessage: '<p>Bienvenue.</p>',
      completionMessage: '<p>Merci.</p>',
    });
  });
});
