import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import Keycloak from 'keycloak-js';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/env.dev';

const CLE_DEMO = 'lumimind_demo_mode';

/** Repli de développement : `?demo=1` simule un manager sans passer par Keycloak. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private utilisateur: Record<string, any> | null = null;
  private rolesSession: string[] | null = null;
  private sessionInitialisee = false;

  constructor(
    private readonly keycloak: Keycloak,
    private readonly http: HttpClient,
  ) {}

  isLoggedIn(): boolean {
    return this.utilisateur !== null;
  }

  isSessionInitialized(): boolean {
    return this.sessionInitialisee;
  }

  login(): void {
    if (this.isDemoMode()) {
      this.utilisateur = this.demoUser();
      return;
    }

    void this.keycloak.login({ redirectUri: `${window.location.origin}/redirect` });
  }

  logout(): void {
    this.utilisateur = null;
    this.rolesSession = null;
    this.sessionInitialisee = false;
    this.clearBrowserSession();
  }

  async initialiserSession(): Promise<void> {
    if (this.sessionInitialisee) {
      return;
    }

    try {
      if (this.isDemoMode()) {
        this.utilisateur = this.demoUser();
        this.rolesSession = ['manager'];
      } else if (!this.keycloak.authenticated) {
        this.utilisateur = null;
        this.rolesSession = [];
      } else {
        this.utilisateur = (await this.keycloak.loadUserProfile()) as unknown as Record<
          string,
          any
        >;
        this.rolesSession = this.rolesFromKeycloak();

        try {
          const session = await firstValueFrom(
            this.http.get<{ roles: string[] }>(`${environment.apiUrl}/user/session`),
          );
          if (
            !Array.isArray(session.roles) ||
            !session.roles.every((role) => typeof role === 'string')
          ) {
            throw new Error('Réponse invalide pour les rôles de session.');
          }
          this.rolesSession = [...new Set(session.roles)];
        } catch (error) {
          console.error('Impossible de récupérer les rôles effectifs de la session.', error);
        }
      }
    } catch {
      this.utilisateur = null;
      this.rolesSession = [];
    } finally {
      this.sessionInitialisee = true;
    }
  }

  getClientRoles(): string[] {
    return this.rolesSession ?? this.rolesFromKeycloak();
  }

  private rolesFromKeycloak(): string[] {
    const clientRoles = this.keycloak.resourceAccess?.[environment.keycloak.clientId]?.roles ?? [];
    const realmRoles = this.keycloak.realmAccess?.roles ?? [];
    const tokenClaims = this.keycloak.tokenParsed as Record<string, unknown> | undefined;
    const groupClaims = tokenClaims?.['groups'];
    const groups = Array.isArray(groupClaims)
      ? groupClaims.filter((group): group is string => typeof group === 'string')
      : [];
    const groupRoles: Record<string, string> = {
      '/admin': 'admin',
      '/superadmin': 'superadmin',
      '/manager': 'manager',
      '/apprenant': 'apprenant',
    };
    const rolesFromGroups = groups.flatMap((group) =>
      groupRoles[group] ? [groupRoles[group]] : [],
    );

    return [...new Set([...clientRoles, ...realmRoles, ...rolesFromGroups])];
  }

  hasRole(role: string): boolean {
    return this.getClientRoles().includes(role);
  }

  role(): string {
    const roles = this.getClientRoles();
    if (roles.includes('admin')) {
      return 'admin';
    }
    if (roles.includes('superadmin')) {
      return 'superadmin';
    }
    if (roles.includes('manager')) {
      return 'manager';
    }
    if (roles.includes('apprenant')) {
      return 'apprenant';
    }
    return '';
  }

  getDisplayName(): string {
    const user = this.utilisateur ?? {};
    const fullName = [
      user['firstName'] ?? user['given_name'],
      user['lastName'] ?? user['family_name'],
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    return user['name'] || fullName || user['preferred_username'] || user['username'] || 'Manager';
  }

  getFirstName(): string {
    const user = this.utilisateur ?? {};
    return (
      user['firstName'] || user['given_name'] || this.getDisplayName().split(' ')[0] || 'Manager'
    );
  }

  getMatricule(): string {
    const user = this.utilisateur ?? {};
    const tokenClaims = this.keycloak.tokenParsed as Record<string, unknown> | undefined;
    const matricule =
      tokenClaims?.['matricule'] ??
      user?.['matricule'] ??
      user?.['preferred_username'] ??
      user?.['username'];
    return Array.isArray(matricule)
      ? String(matricule[0] ?? '')
      : String(matricule ?? 'Non renseigne');
  }

  private demoUser(): Record<string, string> {
    return {
      firstName: 'Demo',
      lastName: 'Manager',
      name: 'Demo Manager',
      preferred_username: 'demo-manager',
      username: 'demo-manager',
    };
  }

  private isDemoMode(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }

    const demoParam = new URLSearchParams(window.location.search).get('demo');
    if (demoParam === '1' || demoParam === 'true') {
      localStorage.setItem(CLE_DEMO, '1');
      return true;
    }

    return localStorage.getItem(CLE_DEMO) === '1';
  }

  private clearBrowserSession(): void {
    try {
      sessionStorage.clear();
      localStorage.removeItem(CLE_DEMO);
      localStorage.clear();
    } catch {
      // stockage indisponible : la redirection reste tentée
    }

    if (this.keycloak?.authenticated) {
      void this.keycloak.logout({ redirectUri: `${window.location.origin}/redirect` });
      return;
    }

    window.location.href = this.buildLoginUrl();
  }

  private buildLoginUrl(): string {
    const base = `${environment.keycloak.url}/realms/${environment.keycloak.realm}/protocol/openid-connect/auth`;
    const params = new URLSearchParams({
      client_id: environment.keycloak.clientId,
      redirect_uri: `${window.location.origin}/redirect`,
      response_mode: 'fragment',
      response_type: 'code',
      scope: 'openid',
    });
    return `${base}?${params.toString()}`;
  }
}
