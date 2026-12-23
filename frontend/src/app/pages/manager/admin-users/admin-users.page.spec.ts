import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ApiService,
  GpaoUserAccess,
  ManagerPlpfScope,
  ParametrageOption,
} from '../../../services/api/api.services';
import { AdminUsersPageComponent } from './admin-users.page';

describe('AdminUsersPageComponent', () => {
  let fixture: ComponentFixture<AdminUsersPageComponent>;
  let component: AdminUsersPageComponent;
  const utilisateur: GpaoUserAccess = {
    id: '40059',
    matricule: '40059',
    nom: 'Utilisateur GPAO',
    roles: [],
    manager_scopes: [],
    reclamation_processes: [],
  };
  const perimetre: ManagerPlpfScope = {
    processus_id: 'process-1',
    processus_label: 'Développement',
  };
  const getAdminUsers = vi.fn(() => of([utilisateur]));
  const getLignesProduction = vi.fn(() => of([{ id: 'line-1', label: 'Ligne 1' }]));
  const updateAccess = vi.fn();

  beforeEach(async () => {
    getAdminUsers.mockReset();
    getAdminUsers.mockReturnValue(of([utilisateur]));
    getLignesProduction.mockReset();
    getLignesProduction.mockReturnValue(of([{ id: 'line-1', label: 'Ligne 1' }]));
    updateAccess.mockReset();
    await TestBed.configureTestingModule({
      imports: [AdminUsersPageComponent],
      providers: [
        {
          provide: ApiService,
          useValue: {
            getProcessus: () => of([]),
            getLignesProduction,
            getAdminUsers,
            updateAdminUserAccess: updateAccess,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminUsersPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('requires a PLPF perimeter before assigning the manager role', () => {
    component.utilisateurSelectionne = utilisateur;
    component.rolesManager = true;

    component.sauvegarderAcces();

    expect(updateAccess).not.toHaveBeenCalled();
    expect(component.erreur).toContain('périmètre');
  });

  it('requires a line only for Production and Administration scopes', () => {
    component.processusOptions = [
      { id: 'production', label: 'Production' },
      { id: 'administration', label: 'Administration' },
      { id: 'other', label: 'Autre processus' },
    ] satisfies ParametrageOption[];

    component.choisirProcessus('production');
    expect(component.ligneObligatoire).toBe(true);
    expect(getLignesProduction).toHaveBeenCalledWith('production');

    component.choisirProcessus('other');
    expect(component.ligneObligatoire).toBe(false);
    expect(getLignesProduction).toHaveBeenCalledTimes(1);
    component.ajouterPerimetre();

    expect(component.managerScopes).toEqual([
      expect.objectContaining({ processus_id: 'other', ligne_id: null }),
    ]);
  });

  it('displays at most ten users and paginates with a lookahead row', () => {
    const utilisateurs = Array.from({ length: 11 }, (_, index) => ({
      ...utilisateur,
      id: `400${index}`,
      matricule: `400${index}`,
      nom: `Utilisateur ${index}`,
    }));
    getAdminUsers.mockReturnValue(of(utilisateurs));

    component.chargerUtilisateurs();
    fixture.detectChanges();

    expect(getAdminUsers).toHaveBeenLastCalledWith('', 0, 11);
    expect(component.utilisateurs).toHaveLength(10);
    expect(component.suivantsDisponibles).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(10);

    component.pageSuivante();
    expect(component.page).toBe(1);
    expect(getAdminUsers).toHaveBeenLastCalledWith('', 10, 11);
  });

  it('opens the role and PLPF editor in a modal from the manage action', () => {
    fixture.detectChanges();
    const manageButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.trim() === 'Gérer');

    manageButton?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Périmètres PLPF');
    expect(fixture.nativeElement.textContent).not.toContain('Gérez les accès');
  });

  it('saves the selected roles and PLPF scopes for the GPAO matricule', () => {
    updateAccess.mockReturnValue(of({ ...utilisateur, roles: ['manager'], manager_scopes: [perimetre] }));
    component.utilisateurSelectionne = utilisateur;
    component.rolesAdmin = true;
    component.rolesManager = true;
    component.managerScopes = [perimetre];

    component.sauvegarderAcces();

    expect(updateAccess).toHaveBeenCalledWith('40059', {
      roles: ['admin', 'manager'],
      manager_scopes: [perimetre],
      reclamation_processes: [],
    });
    expect(component.message).toContain('40059');
  });

  it('saves complaint responsibility for the selected process', () => {
    const responsibility = {
      processus_id: 'process-1',
      processus_label: 'Développement',
    };
    updateAccess.mockReturnValue(
      of({
        ...utilisateur,
        roles: ['reclamation_responsable'],
        reclamation_processes: [responsibility],
      }),
    );
    component.utilisateurSelectionne = utilisateur;
    component.processusOptions = [{ id: 'process-1', label: 'Développement' }];
    component.processusResponsableDraft = 'process-1';

    component.ajouterProcessusResponsable();
    component.sauvegarderAcces();

    expect(updateAccess).toHaveBeenCalledWith('40059', {
      roles: ['reclamation_responsable'],
      manager_scopes: [],
      reclamation_processes: [{ processus_id: 'process-1' }],
    });
  });
});
