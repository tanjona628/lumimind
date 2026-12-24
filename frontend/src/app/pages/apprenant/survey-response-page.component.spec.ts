import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  ApiService,
  PublishedSurveySummary,
  SurveyQuestionnaireResponse,
} from '../../services/api/api.services';
import { SurveyParticipantComponent } from './survey-participant.component';
import { SurveyResponsePageComponent } from './survey-response-page.component';

describe('learner survey navigation', () => {
  it('stops the loading state and reports a timeout if the survey list never responds', () => {
    vi.useFakeTimers();
    try {
      const component = new SurveyParticipantComponent(
        { getPublishedSurveys: () => NEVER } as unknown as ApiService,
        { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
        { navigate: vi.fn() } as never,
      );

      component.ngOnInit();
      expect(component.chargement).toBe(true);

      vi.advanceTimersByTime(20_000);

      expect(component.chargement).toBe(false);
      expect(component.erreur).toContain('chargement des sondages a expiré');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows surveys in collapsible category tables', async () => {
    const surveys: PublishedSurveySummary[] = [
      {
        id: 'survey-1',
        title: 'Retour sur la formation',
        description: 'Votre avis sur le contenu.',
        category: 'Sécurité',
        responseMode: 'ANONYMOUS',
        completed: false,
        canRespond: true,
      },
      {
        id: 'survey-2',
        title: 'Évaluation des supports',
        description: '',
        category: 'Sécurité',
        responseMode: 'IDENTIFIED',
        completed: true,
        canRespond: false,
      },
    ];
    await TestBed.configureTestingModule({
      imports: [SurveyParticipantComponent],
      providers: [
        {
          provide: ApiService,
          useValue: { getPublishedSurveys: () => of(surveys) },
        },
        {
          provide: Router,
          useValue: { navigate: vi.fn(), url: '/apprenant' },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SurveyParticipantComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Sécurité');
    expect(root.textContent).toContain('2 sondages');

    const categoryButton = Array.from(root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Sécurité'),
    );
    expect(categoryButton?.getAttribute('aria-expanded')).toBe('false');
    categoryButton?.click();
    fixture.detectChanges();

    expect(categoryButton?.getAttribute('aria-expanded')).toBe('true');
    const table = root.querySelector('table');
    expect(table).not.toBeNull();
    expect(table?.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(table?.textContent).toContain('Retour sur la formation');
    expect(table?.textContent).toContain('Répondu');
  });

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

  it('returns managers to the manager survey list after opening an assigned survey', () => {
    const navigate = vi.fn();
    const component = new SurveyParticipantComponent(
      {} as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      { navigate, url: '/manager' } as never,
    );
    component.managerMode = true;

    component.ouvrirQuestionnaire({ id: 'survey-1' } as PublishedSurveySummary);

    expect(navigate).toHaveBeenCalledWith(['/apprenant/sondages', 'survey-1'], {
      state: { returnUrl: '/manager', menuActif: 'Mes Sondages' },
    });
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
