import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { NEVER, of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  let tokenClaims: Record<string, string | number>;
  let chargerProfil: ReturnType<typeof vi.fn>;
  let rolesEffectifs: string[];
  let rolesKeycloak: string[];
  let chargerRoles: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    tokenClaims = {
      sub: 'subject-40059',
      exp: Math.floor(Date.now() / 1000) + 600,
      given_name: 'Tanjona',
      family_name: 'HARIMANANA',
      preferred_username: '40059',
      matricule: '40059',
    };
    chargerProfil = vi.fn(() => Promise.reject(new Error('Le profil ne doit pas être chargé.')));
    rolesEffectifs = ['apprenant'];
    rolesKeycloak = [];
    chargerRoles = vi.fn(() => of({ roles: rolesEffectifs }));

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        {
          provide: HttpClient,
          useValue: { get: chargerRoles },
        },
        {
          provide: Keycloak,
          useValue: {
            authenticated: true,
            resourceAccess: { lumimind: { roles: rolesKeycloak } },
            realmAccess: { roles: [] },
            tokenParsed: tokenClaims,
            loadUserProfile: chargerProfil,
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
    expect(chargerRoles).toHaveBeenCalledOnce();
  });

  it('refreshes assigned roles from the backend after a page reload', async () => {
    const authService = TestBed.inject(AuthService);
    await authService.initialiserSession();

    const reloadedAuthService = new AuthService(
      TestBed.inject(Keycloak),
      TestBed.inject(HttpClient),
    );
    await reloadedAuthService.initialiserSession();

    expect(reloadedAuthService.getClientRoles()).toEqual(['apprenant']);
    expect(chargerRoles).toHaveBeenCalledTimes(2);
  });

  it('initializes the session after a bounded role lookup and falls back to token roles', async () => {
    rolesKeycloak.push('manager');
    chargerRoles.mockImplementation(() => NEVER);
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();

    try {
      const authService = TestBed.inject(AuthService);
      const initialization = authService.initialiserSession();

      await vi.advanceTimersByTimeAsync(2_500);
      await initialization;

      expect(authService.isSessionInitialized()).toBe(true);
      expect(authService.hasRole('manager')).toBe(true);
      expect(logError).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      logError.mockRestore();
    }
  });

  it('uses token identity claims without waiting for the Keycloak profile endpoint', async () => {
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.isLoggedIn()).toBe(true);
    expect(authService.getDisplayName()).toBe('Tanjona HARIMANANA');
    expect(authService.getMatricule()).toBe('40059');
    expect(chargerProfil).not.toHaveBeenCalled();
  });

  it('assigns the learner role when the backend returns no application roles', async () => {
    rolesEffectifs = [];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual(['apprenant']);
    expect(authService.hasRole('apprenant')).toBe(true);
  });

  it('loads assigned roles even when the token already has a recognized role', async () => {
    rolesKeycloak.push('manager');
    rolesEffectifs = ['manager'];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual(['manager', 'apprenant']);
    expect(authService.hasRole('apprenant')).toBe(true);
    expect(chargerRoles).toHaveBeenCalledOnce();
  });

  it('keeps the learner role in addition to an administrator role', async () => {
    rolesEffectifs = ['admin'];
    const authService = TestBed.inject(AuthService);

    await authService.initialiserSession();

    expect(authService.getClientRoles()).toEqual(['admin', 'apprenant']);
  });
});
