import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { of } from 'rxjs';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  let profil: Record<string, string>;
  let rolesEffectifs: string[];
  let rolesKeycloak: string[];

  beforeEach(() => {
    profil = { preferred_username: '40060' };
    rolesEffectifs = ['apprenant'];
    rolesKeycloak = [];

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        {
          provide: HttpClient,
          useValue: { get: () => of({ roles: rolesEffectifs }) },
        },
        {
          provide: Keycloak,
          useValue: {
            authenticated: true,
            resourceAccess: { lumimind: { roles: rolesKeycloak } },
            realmAccess: { roles: [] },
            loadUserProfile: async () => profil,
          },
        },
      ],
    });
  });

  it('uses the role resolved by the backend for a GPAO learner', async () => {
    rolesEffectifs = ['apprenant'];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual(['apprenant']);
    expect(authService.role()).toBe('apprenant');
    expect(authService.hasRole('manager')).toBe(false);
  });

  it('does not infer the learner role from the matricule alone', async () => {
    profil = { preferred_username: '40060' };
    rolesEffectifs = [];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual([]);
    expect(authService.hasRole('apprenant')).toBe(false);
  });

  it('preserves manager roles resolved by the backend', async () => {
    profil = { preferred_username: '40061' };
    rolesEffectifs = ['manager'];
    rolesKeycloak = ['manager'];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toContain('manager');
    expect(authService.hasRole('apprenant')).toBe(false);
  });
});
