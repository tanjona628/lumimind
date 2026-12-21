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

  it('n’autorise pas la planification d’un QCM sans date ni audience', () => {
    const quiz: Quiz = {
      id: 'quiz-required-planning',
      titre: 'QCM à planifier',
      description: '',
      cours_id: null,
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    const api = { updateQuizSchedule: vi.fn() };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.contenuSelectionne = {
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      statut: quiz.statut,
      datePublication: null,
      publieLe: null,
      classification: 'Quiz autonome',
      quiz,
    };

    expect(page.peutEnregistrerPlanning).toBe(false);
    page.enregistrerPlanning();
    expect(page.erreur).toContain('Choisissez une date');

    page.datePublication = '2030-01-02';
    expect(page.peutEnregistrerPlanning).toBe(false);
    page.enregistrerPlanning();
    expect(page.erreur).toContain('Sélectionnez les personnes');

    page.quizAudienceSettings.assignedUserIds = ['learner-1'];
    expect(page.peutEnregistrerPlanning).toBe(true);
    expect(api.updateQuizSchedule).not.toHaveBeenCalled();
  });

  it('enregistre les destinataires et la date pour un quiz autonome', () => {
    const quiz: Quiz = {
      id: 'quiz-1',
      titre: 'Quiz sécurité',
      description: '',
      cours_id: null,
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'BROUILLON',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
      settings: { assignedUserIds: ['learner-1'] },
    };
    const api = {
      updateQuizSchedule: vi.fn(() =>
        of({ ...quiz, statut: 'PLANIFIE', date_publication_prevue: '2030-01-02T10:00:00Z' }),
      ),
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
      classification: 'Quiz autonome',
      quiz,
    };
    page.contenuSelectionne = item;
    page.datePublication = '2030-01-02';
    page.dateFinPublication = '2030-01-02';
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
      new Date(2030, 0, 3, 6, 0, 0, 0).toISOString(),
    );
    expect(api.updateQuizSchedule).toHaveBeenCalledOnce();
    expect(page.quizPublieConfirmation).toBeNull();
    expect(page.fenetreOuverte).toBe(true);
  });

  it('affiche la confirmation uniquement après la publication effective du QCM', () => {
    const quiz: Quiz = {
      id: 'quiz-publish-now',
      titre: 'QCM immédiat',
      description: '',
      cours_id: null,
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    const api = {
      updateQuizSchedule: vi.fn(() => of({ ...quiz, statut: 'VALIDE_N1' as const })),
      publishQuiz: vi.fn(() => of({ ...quiz, statut: 'PUBLIE' as const })),
    };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.contenuSelectionne = {
      id: quiz.id,
      type: 'quiz',
      titre: quiz.titre,
      statut: 'VALIDE_N1',
      datePublication: null,
      publieLe: null,
      classification: 'Quiz autonome',
      quiz,
    };
    page.fenetreOuverte = true;
    page.datePublication = page.dateLocaleActuelle;
    page.dateFinPublication = page.dateLocaleActuelle;
    page.quizAudienceSettings = {
      assignedUserIds: [],
      assignedGroupIds: [],
      allUsers: true,
      excludedUserIds: [],
    };

    page.enregistrerPlanning();

    expect(api.updateQuizSchedule).toHaveBeenCalledWith(
      quiz.id,
      null,
      expect.objectContaining({ allUsers: true }),
      expect.any(String),
    );
    expect(api.publishQuiz).toHaveBeenCalledWith(quiz.id);
    expect(page.quizPublieConfirmation).toEqual({ titre: quiz.titre });
    expect(page.fenetreOuverte).toBe(false);
    expect(page.message).toBe('');

    page.fermerConfirmationPublicationQuiz();
    expect(page.quizPublieConfirmation).toBeNull();
  });

  it('programme un sondage validé sans exiger d’assignation', () => {
    const survey = {
      id: 'survey-audience',
      settings: {
        title: 'Sondage destinataires',
        managerCreation: {
          classification: {
            processusId: 'process-a',
            ligneId: '',
            planId: '',
            fonctionId: '',
            libelles: { processus: 'Processus A', ligne: '', plan: '', fonction: '' },
          },
        },
      },
      statut: 'VALIDE_N1',
    } as unknown as SurveyRecord;
    const api = {
      updateSurveySchedule: vi.fn(() =>
        of({ ...survey, statut: 'PLANIFIE' as const, date_publication_prevue: '2030-01-02T10:00:00Z' }),
      ),
    };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    page.contenuSelectionne = {
      id: survey.id,
      type: 'sondage',
      titre: 'Sondage destinataires',
      statut: survey.statut,
      datePublication: null,
      publieLe: null,
      classification: 'Processus A',
      plpf: {
        processusId: 'process-a',
        ligneId: '',
        planId: '',
        fonctionId: '',
        processus: 'Processus A',
        ligne: '',
        plan: '',
        fonction: '',
      },
      sondage: survey,
    };
    page.datePublication = '2030-01-02';
    page.enregistrerPlanning();

    expect(api.updateSurveySchedule).toHaveBeenCalledWith(survey.id, expect.any(String));
    expect(page.message).toContain('Publication programmée');
  });

  it('ouvre le modal pour le quiz demandé depuis sa fiche de cours', () => {
    const quiz: Quiz = {
      id: 'quiz-demanded',
      titre: 'Quiz demandé',
      description: '',
      cours_id: 'course-1',
      module_id: null,
      questions: [],
      niveau: 'INTERMEDIAIRE',
      langue: 'fr',
      statut: 'VALIDE_N1',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
    };
    const course = {
      id: 'course-1',
      titre: 'Cours lié',
      processus_id: 'process-1',
      ligne_id: 'line-1',
      plan_id: 'plan-1',
      fonction_id: 'function-1',
      statut: 'VALIDE_N1',
      assignations: [{ id: 'learner-1', matricule: 'learner-1', nom: 'Apprenant' }],
      modules: [],
    } as Course;
    const api = {
      getMyCourses: vi.fn(() => of([course])),
      getMySurveys: vi.fn(() => of([])),
      getMyTests: vi.fn(() => of([])),
      getMyQuizzes: vi.fn(() => of([quiz])),
    };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const demandeTraitee = vi.fn();
    page.quizDemandeTraitee.subscribe(demandeTraitee);
    page.quizIdDemandee = quiz.id;

    page.chargerContenus();

    expect(page.contenuSelectionne?.id).toBe(course.id);
    expect(page.contenuSelectionne?.statut).toBe('VALIDE_N1');
    expect(page.publicationPossible).toBe(true);
    expect(page.fenetreOuverte).toBe(true);
    expect(demandeTraitee).toHaveBeenCalledWith(quiz.id);
  });

  it('ouvre le planificateur modal du cours demandé après la configuration de son audience', () => {
    const course = {
      id: 'course-demanded',
      titre: 'Cours demandé',
      processus_id: 'process-1',
      ligne_id: 'line-1',
      plan_id: 'plan-1',
      fonction_id: 'function-1',
      statut: 'VALIDE_N1',
      assignations: [{ id: '40001', matricule: '40001', nom: 'Apprenant test' }],
      modules: [],
    } as Course;
    const api = {
      getMyCourses: vi.fn(() => of([course])),
      getMySurveys: vi.fn(() => of([])),
      getMyTests: vi.fn(() => of([])),
      getMyQuizzes: vi.fn(() => of([])),
    };
    const page = new PublicationPlanificationPage(
      api as unknown as ApiService,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    const modalFerme = vi.fn();
    page.coursePlanificationFermee.subscribe(modalFerme);
    page.modalSeulement = true;
    page.courseIdDemandee = course.id;

    page.chargerContenus();

    expect(page.contenuSelectionne?.id).toBe(course.id);
    expect(page.fenetreOuverte).toBe(true);
    expect(page.quizAudienceSettings.assignedUserIds).toEqual(['40001']);

    page.fermerFenetre();

    expect(modalFerme).toHaveBeenCalledOnce();
  });

  it('n’expose pas une planification distincte pour les quiz liés à un cours', () => {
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
          assignation: {
            userIds: ['learner-1'],
            groupIds: [],
            allUsers: false,
            excludedUserIds: [],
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
    expect(page.contenusFiltres).toEqual([]);
    page.filtreType = 'tous';
    page.filtreProcessusId = 'processus-a';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['course-1']);
    page.filtreProcessusId = 'processus-b';
    expect(page.contenusFiltres.map((item) => item.id)).toEqual(['survey-1']);
    expect(page.processusOptions.map((option) => option.id)).toEqual([
      'processus-a',
      'processus-b',
    ]);
  });
});
