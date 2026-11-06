import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../core/auth/auth.service';
import { ApiService, Course } from '../../services/api/api.services';
import { UserComponent } from './apprenant';

describe('UserComponent', () => {
  let component: UserComponent;
  let fixture: ComponentFixture<UserComponent>;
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserComponent],
      providers: [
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
          useValue: { getAssignedCourses: () => of([coursTest]) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserComponent);
    component = fixture.componentInstance;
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
    expect(fixture.nativeElement.textContent).not.toContain('Voulez-vous vraiment vous déconnecter ?');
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

  it('displays assigned courses and opens their readable program', () => {
    fixture.detectChanges();

    expect(component.coursFiltres.map((cours) => cours.titre)).toEqual([
      'Formation sécurité',
    ]);

    component.ouvrirCours(coursTest);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Formation sécurité');
    expect(fixture.nativeElement.textContent).toContain('Les consignes');
  });
});
