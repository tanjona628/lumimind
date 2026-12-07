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
    ligne_id: null,
    plan_id: null,
    fonction_id: null,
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

  it('displays assigned courses and navigates to the dedicated reader', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent.trim()).toBe('Mes QCM');
    expect(component.coursFiltres.map((cours) => cours.titre)).toEqual(['Formation sécurité']);

    component.ouvrirCours(coursTest);
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/apprenant', 'cours', 'course-1']);
  });

  it('opens a course quiz selector from the course card', () => {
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
