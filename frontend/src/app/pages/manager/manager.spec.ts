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

    expect(component.popupCreationOuvert).toBe(true);
    expect(component.creationCoursOuverte).toBe(false);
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
    expect(component.creationCoursOuverte).toBe(false);
  });
});
