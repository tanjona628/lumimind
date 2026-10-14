import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiService } from '../../services/api/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { ManagerComponent } from './manager';

describe('Manager', () => {
  let component: ManagerComponent;
  let fixture: ComponentFixture<ManagerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManagerComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            getDisplayName: () => '',
            getFirstName: () => '',
            getMatricule: () => '',
            hasRole: () => false,
            logout: () => {},
          },
        },
        {
          provide: ApiService,
          useValue: {
            getProcessus: () => of([]),
            getAssignableCourseUsers: (_search: string) => of([]),
            getCourses: () => of([]),
            getLignesProduction: () => of([]),
            getPlans: () => of([]),
            getFonctions: () => of([]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ManagerComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should open the PLPF popup when creating a course', () => {
    component.commencerCreationCours();
    fixture.detectChanges();

    expect(component.popupCreationOuvert).toBe(true);
    expect(component.creationCoursOuverte).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Assigner le cours');
  });

  it('opens a separate assignment step after course metadata', () => {
    component.validerMetadonnees({
      titre: 'Formation initiale',
      description: '',
      objectifs: '',
      public_cible: '',
    });
    fixture.detectChanges();

    expect(component.popupAssignationOuvert).toBe(true);
    expect(component.creationCoursOuverte).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Assigner le cours');
  });

  it('keeps multiple selected assignees when search results change', () => {
    const firstUser = { id: 'user-1', matricule: 'EMP-001', nom: 'Élodie Martin' };
    const secondUser = { id: 'user-2', matricule: 'EMP-002', nom: 'Paul Durand' };
    component.utilisateursAssignables = [firstUser, secondUser];
    component.basculerAssignation(firstUser);
    component.basculerAssignation(secondUser);
    component.utilisateursAssignables = [
      { id: 'user-3', matricule: 'EMP-003', nom: 'Sam Lee' },
    ];

    expect(component.utilisateursAssignablesFiltres.map((user) => user.id)).toEqual(['user-3']);
    expect(component.assignationCoursIds).toEqual(['user-1', 'user-2']);
    expect(component.utilisateursSelectionnes.map((user) => user.nom)).toEqual([
      'Élodie Martin',
      'Paul Durand',
    ]);
  });

  it('should open an existing course in the editor', () => {
    component.ouvrirCours('course-123');

    expect(component.creationCoursOuverte).toBe(true);
    expect(component.courseIdEnCours).toBe('course-123');
  });

  it('should close every popup when a menu entry is selected', () => {
    component.commencerCreationCours();
    component.selectionnerMenu('Banque Documentaire');

    expect(component.popupCreationOuvert).toBe(false);
    expect(component.popupMetadonneesOuvert).toBe(false);
    expect(component.popupAssignationOuvert).toBe(false);
    expect(component.creationCoursOuverte).toBe(false);
  });
});
