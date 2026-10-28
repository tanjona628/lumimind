import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  let profil: Record<string, string>;

  beforeEach(() => {
    profil = { preferred_username: '40060' };

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        {
          provide: Keycloak,
          useValue: {
            authenticated: true,
            resourceAccess: { lumimind: { roles: ['manager'] } },
            realmAccess: { roles: [] },
            loadUserProfile: async () => profil,
          },
        },
      ],
    });
  });

  it('forces matricule 40060 into the learner space, even with a manager role', async () => {
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual(['apprenant']);
    expect(authService.role()).toBe('apprenant');
    expect(authService.hasRole('manager')).toBe(false);
  });

  it('preserves manager roles for other matricules', async () => {
    profil = { preferred_username: '40061' };
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toContain('manager');
    expect(authService.hasRole('apprenant')).toBe(false);
  });
});
