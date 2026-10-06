import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../services/api/api.services';
import { AuthService } from '../../services/auth/auth.service';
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
            logout: () => {},
          },
        },
        { provide: ApiService, useValue: { getProcessus: () => of([]) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ManagerComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should open an existing course in the editor', () => {
    component.ouvrirCours('course-123');

    expect(component.creationCoursOuverte).toBeTrue();
    expect(component.courseIdEnCours).toBe('course-123');
  });
});
