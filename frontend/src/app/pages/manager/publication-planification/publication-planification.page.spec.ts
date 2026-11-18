import '@angular/compiler';
import { ChangeDetectorRef } from '@angular/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiService, Course, Quiz, SurveyRecord } from '../../../services/api/api.services';
import { PublicationPlanificationPage } from './publication-planification.page';

describe('PublicationPlanificationPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('assigne les destinataires lors de la planification et avant la publication immédiate', () => {
    const quiz: Quiz = {
      id: 'quiz-1',
      titre: 'Quiz sécurité',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
      settings: { assignedUserIds: ['learner-1'] },
    };
    const api = {
      updateQuizSchedule: vi
        .fn()
        .mockReturnValueOnce(
          of({ ...quiz, statut: 'PLANIFIE', date_publication_prevue: '2030-01-02T10:00:00Z' }),
        )
        .mockReturnValueOnce(of(quiz)),
      publishQuiz: vi.fn(() => of({ ...quiz, statut: 'PUBLIE' })),
    };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const item = {
      id: quiz.id,
      type: 'quiz' as const,
      titre: quiz.titre,
      statut: 'VALIDE_N1',
      datePublication: null,
      publieLe: null,
      classification: 'Associé à un cours',
      quiz,
    };
    page.contenuSelectionne = item;
    page.datePublication = '2030-01-02T10:00';
    page.quizAudienceSettings = {
      assignedUserIds: ['learner-1'],
      assignedGroupIds: [],
      allUsers: false,
      excludedUserIds: [],
    };

    page.enregistrerPlanning();

    expect(api.updateQuizSchedule).toHaveBeenNthCalledWith(
      1,
      quiz.id,
      expect.any(String),
      page.quizAudienceSettings,
    );
    vi.stubGlobal('window', { confirm: vi.fn(() => true) });

    page.publierMaintenant();

    expect(api.updateQuizSchedule).toHaveBeenNthCalledWith(
      2,
      quiz.id,
      null,
      page.quizAudienceSettings,
    );
    expect(api.publishQuiz).toHaveBeenCalledWith(quiz.id);
  });

  it('filtre les contenus par type et par identifiants PLPF, y compris les quiz liés à un cours', () => {
    const course = {
      id: 'course-1',
      titre: 'Cours',
      processus_id: 'processus-a',
      ligne_id: 'ligne-a',
      plan_id: 'plan-a',
      fonction_id: 'fonction-a',
      processus_label: 'Processus A',
      ligne_label: 'Ligne A',
      plan_label: 'Plan A',
      fonction_label: 'Fonction A',
      statut: 'VALIDE_N1',
    } as Course;
    const survey = {
      id: 'survey-1',
      settings: {
        title: 'Sondage',
        managerCreation: {
          classification: {
            processusId: 'processus-b',
            ligneId: 'ligne-b',
            planId: 'plan-b',
            fonctionId: 'fonction-b',
            libelles: {
              processus: 'Processus B',
              ligne: 'Ligne B',
              plan: 'Plan B',
              fonction: 'Fonction B',
            },
          },
        },
      },
      statut: 'VALIDE_N1',
    } as unknown as SurveyRecord;
    const quiz: Quiz = {
      id: 'quiz-1',
      titre: 'Quiz lié',
      cours_id: course.id,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    const api = {
      getMyCourses: vi.fn(() => of([course])),
      getMySurveys: vi.fn(() => of([survey])),
      getMyTests: vi.fn(() => of([])),
      getMyQuizzes: vi.fn(() => of([quiz])),
    } as unknown as ApiService;
    const page = new PublicationPlanificationPage(api, {
      markForCheck: vi.fn(),
    } as unknown as ChangeDetectorRef);

    page.chargerContenus();

    page.filtreType = 'cours';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['course-1']);
    page.filtreType = 'quiz';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['quiz-1']);
    page.filtreType = 'tous';
    page.filtreProcessusId = 'processus-a';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['course-1', 'quiz-1']);
    page.filtreProcessusId = 'processus-b';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['survey-1']);
    expect(page.processusOptions.map((option) => option.id)).toEqual([
      'processus-a',
      'processus-b',
    ]);
  });
});
