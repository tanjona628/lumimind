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
            logout: vi.fn(),
          },
        },
        {
          provide: ApiService,
          useValue: {
            getAssignedCourses: () => of([coursTest]),
            getPublishedQuizzes: () => of([quizTest]),
            recordCourseConsultation: () => of(undefined),
            submitQuizAttempt: () =>
              of({
                id: 'attempt-1',
                quiz_id: 'quiz-1',
                note_sur_20: 20,
                soumise_le: '2026-10-28T00:00:00Z',
              }),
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

  it('displays the same three navigation menus as the manager', () => {
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Cours & Formations');
    expect(text).toContain('Sondages');
    expect(text).toContain('Tests');
    expect(text).toContain('Apprenant');
  });

  it('updates the active section when a learner selects a menu', () => {
    component.selectionnerMenu('Sondages');
    fixture.detectChanges();

    expect(component.menuActif).toBe('Sondages');
    expect(component.descriptionMenu).toContain('sondages');
  });

  it('displays assigned courses and navigates to the dedicated reader', () => {
    fixture.detectChanges();

    expect(component.coursFiltres.map((cours) => cours.titre)).toEqual(['Formation sécurité']);

    component.ouvrirCours(coursTest);
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/apprenant', 'cours', 'course-1']);
  });

  it('displays published quizzes after loading completes', () => {
    component.selectionnerMenu('Quiz');
    fixture.detectChanges();

    expect(component.quizEnChargement).toBe(false);
    expect(component.quizs.map((quiz) => quiz.titre)).toEqual(['Quiz sécurité']);
    expect(fixture.nativeElement.textContent).toContain('Quiz sécurité');
  });

  it('clears the saving state and displays the server error when quiz submission fails', () => {
    component.quizSelectionne = quizTest;
    vi.spyOn(api, 'submitQuizAttempt').mockReturnValue(
      throwError(() => ({ error: { detail: 'Le quiz a expiré.' } })),
    );

    component.soumettreQuiz();
    fixture.detectChanges();

    expect(component.tentativeEnCours).toBe(false);
    expect(component.erreurQuiz).toBe('Le quiz a expiré.');
  });

  it('clears the saving state when quiz submission does not respond', async () => {
    vi.useFakeTimers();
    try {
      component.quizSelectionne = quizTest;
      vi.spyOn(api, 'submitQuizAttempt').mockReturnValue(NEVER);

      component.soumettreQuiz();
      expect(component.tentativeEnCours).toBe(true);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(component.tentativeEnCours).toBe(false);
      expect(component.erreurQuiz).toContain('Le délai d’enregistrement est dépassé');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the saved score and clears the saving state after quiz submission', () => {
    component.quizSelectionne = quizTest;

    component.soumettreQuiz();
    fixture.detectChanges();

    expect(component.tentativeEnCours).toBe(false);
    expect(component.tentative?.note_sur_20).toBe(20);
  });

  it('lets learners retake a quiz after a previous attempt', () => {
    const lastAttempt = {
      id: 'attempt-1',
      quiz_id: 'quiz-1',
      note_sur_20: 20,
      soumise_le: '2026-10-28T00:00:00Z',
    };
    const completedQuiz: Quiz = {
      ...quizTest,
      settings: { attemptsAllowed: 1, attemptsUsed: 1, lastAttempt },
    };
    component.menuActif = 'Quiz';
    component.quizs = [completedQuiz];
    fixture.detectChanges();

    const resultButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Retenter');

    expect(resultButton?.disabled).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Dernier résultat : 20 / 20');
    resultButton?.click();
    fixture.detectChanges();

    expect(component.tentative).toBe(null);
    expect(fixture.nativeElement.textContent).toContain('Soumettre le quiz');
  });
});
