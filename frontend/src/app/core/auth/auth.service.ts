import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import Keycloak from 'keycloak-js';
import { firstValueFrom, timeout } from 'rxjs';

import { environment } from '../../../environments/env.dev';

const CLE_DEMO = 'lumimind_demo_mode';
const CLE_CACHE_ROLES_SESSION = 'lumimind_effective_roles';
const DUREE_CACHE_ROLES_MS = 5 * 60 * 1000;
const DELAI_CHARGEMENT_ROLES_MS = 2_500;
const ROLES_RECONNUS = new Set([
  'admin',
  'superadmin',
  'manager',
  'reclamation_responsable',
  'apprenant',
]);

interface CacheRolesSession {
  sujet: string;
  expireLe: number;
  roles: string[];
}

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

    void this.keycloak.login({ redirectUri: `${window.location.origin}${environment.keycloak.redirectUri}` });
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
        this.rolesSession = ['manager', 'apprenant'];
      } else if (!this.keycloak.authenticated) {
        this.utilisateur = null;
        this.rolesSession = [];
      } else {
        this.utilisateur = this.keycloak.tokenParsed ?? {};
        const rolesKeycloak = this.rolesFromKeycloak();
        const sujet = this.keycloak.tokenParsed?.sub;
        const rolesEnCache = sujet ? this.lireRolesEnCache(sujet) : null;
        try {
          const session = await firstValueFrom(
            this.http
              .get<{ roles: string[] }>(`${environment.apiUrl}/user/session`)
              .pipe(timeout({ first: DELAI_CHARGEMENT_ROLES_MS })),
          );
          if (
            !Array.isArray(session.roles) ||
            !session.roles.every((role) => typeof role === 'string')
          ) {
            throw new Error('Réponse invalide pour les rôles de session.');
          }
          this.rolesSession = this.rolesAvecApprenant(session.roles);
          if (sujet) this.ecrireRolesEnCache(sujet, this.rolesSession);
        } catch (error: unknown) {
          console.error('Impossible de récupérer les rôles effectifs de la session.', error);
          this.rolesSession = this.rolesAvecApprenant(rolesEnCache ?? rolesKeycloak);
        }
      }
    } catch (error: unknown) {
      console.error("Impossible d'initialiser la session utilisateur.", error);
      this.utilisateur = null;
      this.rolesSession = [];
    } finally {
      this.sessionInitialisee = true;
    }
  }

  private lireRolesEnCache(sujet: string): string[] | null {
    if (typeof window === 'undefined') return null;

    try {
      const valeur = window.sessionStorage.getItem(CLE_CACHE_ROLES_SESSION);
      if (!valeur) return null;

      const cache: unknown = JSON.parse(valeur);
      if (!this.estCacheRolesValide(cache, sujet)) {
        window.sessionStorage.removeItem(CLE_CACHE_ROLES_SESSION);
        return null;
      }

      if (cache.expireLe <= Date.now()) {
        window.sessionStorage.removeItem(CLE_CACHE_ROLES_SESSION);
        return null;
      }

      return [...new Set(cache.roles)];
    } catch (error: unknown) {
      console.warn('Impossible de lire le cache local des rôles.', error);
      return null;
    }
  }

  private ecrireRolesEnCache(sujet: string, roles: string[]): void {
    if (typeof window === 'undefined') return;

    const expirationJeton = this.keycloak.tokenParsed?.exp;
    if (typeof expirationJeton !== 'number') return;

    const expireLe = Math.min(Date.now() + DUREE_CACHE_ROLES_MS, expirationJeton * 1000);
    if (expireLe <= Date.now()) return;

    const cache: CacheRolesSession = { sujet, expireLe, roles };
    try {
      window.sessionStorage.setItem(CLE_CACHE_ROLES_SESSION, JSON.stringify(cache));
    } catch (error: unknown) {
      console.warn("Impossible d'enregistrer le cache local des rôles.", error);
    }
  }

  private estCacheRolesValide(value: unknown, sujet: string): value is CacheRolesSession {
    if (typeof value !== 'object' || value === null) return false;

    const cache = value as Partial<CacheRolesSession>;
    return (
      cache.sujet === sujet &&
      typeof cache.expireLe === 'number' &&
      Array.isArray(cache.roles) &&
      cache.roles.every((role) => typeof role === 'string')
    );
  }

  getClientRoles(): string[] {
    const roles = this.rolesSession ?? this.rolesFromKeycloak();
    return roles.length ? this.rolesAvecApprenant(roles) : roles;
  }

  private rolesAvecApprenant(roles: string[]): string[] {
    const resultat = [...new Set(roles)];
    const rolesPrivilegies = [
      'admin',
      'superadmin',
      'manager',
      'reclamation_responsable',
    ];
    if (
      rolesPrivilegies.some((role) => resultat.includes(role)) ||
      !resultat.some((role) => ROLES_RECONNUS.has(role))
    ) {
      resultat.push('apprenant');
    }
    return [...new Set(resultat)];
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
    if (roles.includes('reclamation_responsable')) {
      return 'reclamation_responsable';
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
      void this.keycloak.logout({ redirectUri: `${window.location.origin}${environment.keycloak.redirectUri}` });
      return;
    }

    window.location.href = this.buildLoginUrl();
  }

  private buildLoginUrl(): string {
    const base = `${environment.keycloak.url}/realms/${environment.keycloak.realm}/protocol/openid-connect/auth`;
    const params = new URLSearchParams({
      client_id: environment.keycloak.clientId,
      redirect_uri: `${window.location.origin}${environment.keycloak.redirectUri}`,
      response_mode: 'fragment',
      response_type: 'code',
      scope: 'openid',
    });
    return `${base}?${params.toString()}`;
  }
}
