import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../core/auth/auth.service';
import { ApiService, Course, Quiz } from '../../services/api/api.services';
import { UserComponent } from './apprenant';

describe('UserComponent', () => {
  let component: UserComponent;
  let fixture: ComponentFixture<UserComponent>;
  let api: ApiService;
  let roles: string[];
  const navigate = vi.fn();
  const coursTest: Course = {
    id: 'course-1',
    titre: 'Formation sécurité',
    description: 'Apprendre les bons gestes.',
    objectifs: 'Identifier les risques.',
    processus_id: 'process-1',
    processus_label: 'Prévention',
    ligne_id: 'line-1',
    ligne_label: 'Ligne A',
    plan_id: 'plan-1',
    plan_label: 'Plan A',
    fonction_id: 'function-1',
    fonction_label: 'Fonction A',
    statut: 'PUBLIE',
    cree_par: 'manager-1',
    cree_le: '2026-10-28T00:00:00Z',
    modules: [
      {
        id: 'module-1',
        cours_id: 'course-1',
        titre: 'Introduction',
        ordre: 1,
        lecons: [
          {
            id: 'lesson-1',
            cours_id: 'course-1',
            titre: 'Les consignes',
            ordre: 1,
            statut: 'PUBLIE',
          },
        ],
      },
    ],
  };
  const quizTest: Quiz = {
    id: 'quiz-1',
    titre: 'Quiz sécurité',
    description: 'Quiz de test',
    cours_id: 'course-1',
    questions: [],
    niveau: 'FACILE',
    langue: 'fr',
    statut: 'PUBLIE',
    cree_par: 'manager-1',
    cree_le: '2026-10-28T00:00:00Z',
  };

  beforeEach(async () => {
    navigate.mockReset();
    roles = [];
    await TestBed.configureTestingModule({
      imports: [UserComponent],
      providers: [
        {
          provide: Router,
          useValue: { navigate },
        },
        {
          provide: AuthService,
          useValue: {
            getDisplayName: () => 'Utilisateur test',
            getFirstName: () => 'Utilisateur',
            getMatricule: () => '40060',
            hasRole: (role: string) => roles.includes(role),
            logout: vi.fn(),
          },
        },
        {
          provide: ApiService,
          useValue: {
            getAssignedCourses: () => of([coursTest]),
            getQuizzes: () => of([quizTest]),
            getPublishedQuizzes: () => of([quizTest]),
            recordCourseConsultation: () => of(undefined),
            startQuizAttempt: vi.fn((quizId: string) =>
              of({
                session_id: `session-${quizId}`,
                demarree_le: '2026-11-23T12:00:00+00:00',
                duree_minutes: 7,
              }),
            ),
            submitQuizAttempt: vi.fn(() =>
              of({
                id: 'attempt-1',
                quiz_id: 'quiz-1',
                note_sur_20: 8,
                reponses: { 'question-1': 'option-a' },
                soumise_le: '2026-10-28T00:00:00Z',
              }),
            ),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserComponent);
    component = fixture.componentInstance;
    api = TestBed.inject(ApiService);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('confirms logout with the application dialog', () => {
    const logout = vi.mocked(component.authService.logout);
    component.cours = [];

    component.demanderDeconnexion();
    fixture.detectChanges();

    expect(component.confirmationDeconnexionOuverte).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Voulez-vous vraiment vous déconnecter ?');
    expect(logout).not.toHaveBeenCalled();

    component.confirmerDeconnexion();
    fixture.detectChanges();

    expect(component.confirmationDeconnexionOuverte).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain(
      'Voulez-vous vraiment vous déconnecter ?',
    );
    expect(logout).toHaveBeenCalledOnce();
  });

  it('offers no separate quiz menu to learners', () => {
    fixture.detectChanges();

    expect(component.menus.map(({ label }) => label)).toEqual([
      'Consignes & QCM',
      'Sondages',
      'Tests',
    ]);
    expect(fixture.nativeElement.textContent).not.toContain('Quiz sécurité');
  });

  it('shows managers their assigned-course menu while preserving the learner view', () => {
    roles = ['manager'];

    expect(component.menus[0].label).toBe('Mes consignes & QCM');
    expect(component.menuActifSidebar).toBe('Mes consignes & QCM');
    expect(component.userRoleLabel).toBe('Manager / apprenant');
  });

  it('updates the active section when a learner selects a menu', () => {
    component.selectionnerMenu('Sondages');
    fixture.detectChanges();

    expect(component.menuActif).toBe('Sondages');
    expect(component.descriptionMenu).toContain('sondages');
  });

  it('keeps the assigned courses visible when learners select Consignes & QCM', () => {
    component.selectionnerMenu('Consignes & QCM');
    fixture.detectChanges();

    expect(component.menuActif).toBe('Cours_QCM');
    expect(fixture.nativeElement.querySelector('h1')?.textContent.trim()).toBe('Consignes & QCM');
    expect(fixture.nativeElement.textContent).toContain('Formation sécurité');
    expect(fixture.nativeElement.textContent).not.toContain('Cette rubrique sera renseignée');
  });

  it('displays assigned courses and navigates to the dedicated reader', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent.trim()).toBe('Consignes & QCM');
    expect(component.coursFiltres.map((cours) => cours.titre)).toEqual(['Formation sécurité']);
    expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('1 QCM');
  });

  it('ends the course loading state with a retryable error when the request never responds', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(api, 'getAssignedCourses').mockReturnValue(NEVER);

      component.chargerCours();
      expect(component.chargement).toBe(true);

      await vi.advanceTimersByTimeAsync(20_000);

      expect(component.chargement).toBe(false);
      expect(component.erreur).toContain('prend trop de temps');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[aria-label="Chargement des formations"]')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Les formations n’ont pas pu être chargées');
    } finally {
      vi.useRealTimers();
    }
    expect(fixture.nativeElement.textContent).not.toContain('Formations qui vous sont attribuées');
    const searchInput = fixture.nativeElement.querySelector('input[type="search"]');
    expect(searchInput?.closest('header')).toBe(
      fixture.nativeElement.querySelector('h1')?.closest('header'),
    );

    component.ouvrirCours(coursTest);
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/apprenant', 'cours', 'course-1']);
  });

  it('remembers the administrator or manager area when opening a course from its shell', () => {
    roles = ['manager'];
    component.afficherNavigation = false;

    component.ouvrirCours(coursTest);

    expect(navigate).toHaveBeenCalledWith(['/apprenant', 'cours', 'course-1'], {
      queryParams: { retour: 'manager' },
    });
  });

  it('opens a course quiz selector from the QCM table cell', () => {
    fixture.detectChanges();

    const processButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Prévention'));
    processButton?.click();
    fixture.detectChanges();

    const quizButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Passer au QCM');

    expect(quizButton).toBeTruthy();
    quizButton?.click();
    fixture.detectChanges();

    expect(component.courseQuizId).toBe('course-1');
    expect(fixture.nativeElement.textContent).toContain('Évaluations des consignes');
  });

  it('counts all associated QCM for manager and administrator learner views', () => {
    roles = ['admin'];
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('1 QCM');
    expect(
      Array.from(
        fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
      ).some((button) => button.textContent?.trim() === 'Passer au QCM'),
    ).toBe(true);
  });

  it('opens and closes the learner course table by process', () => {
    fixture.detectChanges();

    const processButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Prévention'));
    const tablePanel = fixture.nativeElement.querySelector('#cours-table-process-1');

    expect(processButton?.getAttribute('aria-expanded')).toBe('false');
    expect(tablePanel?.classList.contains('hidden')).toBe(true);

    processButton?.click();
    fixture.detectChanges();

    expect(processButton?.getAttribute('aria-expanded')).toBe('true');
    expect(tablePanel?.classList.contains('hidden')).toBe(false);

    processButton?.click();
    fixture.detectChanges();

    expect(processButton?.getAttribute('aria-expanded')).toBe('false');
    expect(tablePanel?.classList.contains('hidden')).toBe(true);
  });

  it('keeps PLPF filters independent for each process table', () => {
    const courseProduction: Course = {
      ...coursTest,
      id: 'course-2',
      titre: 'Formation production',
      processus_id: 'process-2',
      processus_label: 'Production',
      ligne_id: 'line-2',
      ligne_label: 'Ligne B',
      plan_id: 'plan-2',
      plan_label: 'Plan B',
      fonction_id: 'function-2',
      fonction_label: 'Fonction B',
    };
    component.cours = [coursTest, courseProduction];
    component.groupesCours = [
      {
        processusId: 'process-1',
        processusLabel: 'Administration',
        cours: [coursTest],
        isOpen: false,
        filtreLigne: '',
        filtrePlan: '',
        filtreFonction: '',
      },
      {
        processusId: 'process-2',
        processusLabel: 'Production',
        cours: [courseProduction],
        isOpen: false,
        filtreLigne: '',
        filtrePlan: '',
        filtreFonction: '',
      },
    ];

    expect(component.lignesDisponibles(component.groupesCours[0]).map(({ label }) => label)).toEqual([
      'Ligne A',
    ]);
    expect(component.lignesDisponibles(component.groupesCours[1]).map(({ label }) => label)).toEqual([
      'Ligne B',
    ]);

    component.changerFiltreLigne('process-2', 'line-2');
    let production = component.groupesCours[1];
    expect(component.plansDisponibles(production).map(({ label }) => label)).toEqual(['Plan B']);

    component.changerFiltrePlan('process-2', 'plan-2');
    production = component.groupesCours[1];
    expect(component.fonctionsDisponibles(production).map(({ label }) => label)).toEqual([
      'Fonction B',
    ]);

    component.changerFiltreFonction('process-2', 'function-2');
    production = component.groupesCours[1];
    expect(component.coursFiltresPourGroupe(production).map(({ id }) => id)).toEqual(['course-2']);
    expect(component.coursFiltresPourGroupe(component.groupesCours[0]).map(({ id }) => id)).toEqual([
      coursTest.id,
    ]);

    component.changerFiltreLigne('process-2', 'line-1');
    production = component.groupesCours[1];
    expect(production.filtrePlan).toBe('');
    expect(production.filtreFonction).toBe('');
  });

  it('starts the timed session as soon as the learner selects a quiz', () => {
    component.selectionnerQuizCours({ ...quizTest, duree_minutes: 7 });

    expect(api.startQuizAttempt).toHaveBeenCalledWith(quizTest.id);
    expect(component.sessionQuiz?.duree_minutes).toBe(7);
    expect(component.sessionQuiz?.session_id).toBe(`session-${quizTest.id}`);
  });

  it('shows multiple-choice guidance and the score beside submitted answers', () => {
    const question = {
      id: 'question-1',
      title: 'Question à choix multiples',
      enonce: 'Question à choix multiples',
      type: 'MULTIPLE_CHOICE' as const,
      type_question: 'MULTIPLE_CHOICE',
      propositions: [],
      points: 1,
      options: [
        { id: 'option-a', label: 'Option A', score: 0 },
        { id: 'option-b', label: 'Option B', score: 0 },
      ],
      correctOptionIds: ['option-a', 'option-b'],
    };
    component.quizSelectionne = {
      ...quizTest,
      settings: { maxScore: 12 },
      questions: [question],
    };
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Plusieurs choix sont possibles.');

    component.quizSelectionne = {
      ...quizTest,
      settings: { maxScore: 12 },
      questions: [{ ...question, type: 'SINGLE_CHOICE', type_question: 'SINGLE_CHOICE' }],
    };
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Plusieurs choix sont possibles.');

    component.tentative = {
      id: 'attempt-1',
      quiz_id: quizTest.id,
      reponses: {},
      note_sur_20: 9,
      soumise_le: '2026-10-28T00:00:00Z',
      resultats: [{ id: question.id, reussie: false, feedback: '' }],
    };
    fixture.detectChanges();
    const content = fixture.nativeElement.textContent as string;
    expect(content.indexOf('Merci d’avoir répondu à ce QCM !')).toBeGreaterThan(
      content.indexOf('Réponses soumises'),
    );
    expect(content).toContain('Réponses soumises');
    expect(content).toContain('9 / 12');
  });

  it('clears the saving state and displays the server error when quiz submission fails', () => {
    component.quizSelectionne = quizTest;
    vi.spyOn(api, 'submitQuizAttempt').mockReturnValue(
      throwError(() => ({ error: { detail: 'Le quiz a expiré.' } })),
    );

    component.soumettreQuiz({ answers: {}, skippedQuestionIds: [] });
    fixture.detectChanges();

    expect(component.tentativeEnCours).toBe(false);
    expect(component.erreurQuiz).toBe('Le quiz a expiré.');
  });

  it('clears the saving state when quiz submission does not respond', async () => {
    vi.useFakeTimers();
    try {
      component.quizSelectionne = quizTest;
      vi.spyOn(api, 'submitQuizAttempt').mockReturnValue(NEVER);

      component.soumettreQuiz({ answers: {}, skippedQuestionIds: [] });
      expect(component.tentativeEnCours).toBe(true);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(component.tentativeEnCours).toBe(false);
      expect(component.erreurQuiz).toContain('Le délai d’enregistrement est dépassé');
    } finally {
      vi.useRealTimers();
    }
  });

  it('saves submitted answers and displays the score returned by the server', () => {
    component.quizSelectionne = quizTest;

    component.soumettreQuiz({
      answers: { 'question-1': 'option-a' },
      skippedQuestionIds: ['question-2'],
    });
    fixture.detectChanges();

    expect(component.tentativeEnCours).toBe(false);
    expect(component.tentative?.note_sur_20).toBe(8);
    expect(api.submitQuizAttempt).toHaveBeenCalledWith(
      quizTest.id,
      { 'question-1': 'option-a' },
      ['question-2'],
    );
    expect(component.reponsesSoumises).toEqual({ 'question-1': 'option-a' });
    expect(fixture.nativeElement.textContent).toContain('8 / 20');
    expect(fixture.nativeElement.textContent).not.toContain('Dernier résultat');
  });
});
