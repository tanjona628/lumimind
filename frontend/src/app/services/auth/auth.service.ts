// src/app/services/auth.service.ts
import { Injectable } from '@angular/core';
import Keycloak from 'keycloak-js';
import { environment } from '../../../environments/env.dev';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private utilisateur: Record<string, any> | null = null;
  private sessionInitialisee = false;

  constructor(private keycloak: Keycloak) {}

  private isLocalDemoEnvironment(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }

    const url = new URLSearchParams(window.location.search);
    const demoParam = url.get('demo');
    if (demoParam === '1' || demoParam === 'true') {
      localStorage.setItem('lumimind_demo_mode', '1');
      return true;
    }

    const storedDemoMode = localStorage.getItem('lumimind_demo_mode');
    if (storedDemoMode === '1') {
      return true;
    }

    return false;
  }

  isLoggedIn(): boolean {
    return this.utilisateur !== null;
  }

  login(): void {
    if (this.isLocalDemoEnvironment()) {
      this.utilisateur = {
        firstName: 'Demo',
        lastName: 'Manager',
        name: 'Demo Manager',
        preferred_username: 'demo-manager',
        username: 'demo-manager',
      };
      return;
    }

    void this.keycloak.login({ redirectUri: `${window.location.origin}/redirect` });
  }

  async initialiserSession(): Promise<void> {
    try {
      if (this.isLocalDemoEnvironment()) {
        this.utilisateur = {
          firstName: 'Demo',
          lastName: 'Manager',
          name: 'Demo Manager',
          preferred_username: 'demo-manager',
          username: 'demo-manager',
        };
      } else if (!this.keycloak.authenticated) {
        this.utilisateur = null;
      } else {
        this.utilisateur = (await this.keycloak.loadUserProfile()) as unknown as Record<string, any>;
      }
    } catch {
      this.utilisateur = null;
    } finally {
      this.sessionInitialisee = true;
    }
  }

  initialisationTerminee(): boolean {
    return this.sessionInitialisee;
  }

  estConnecte(): boolean {
    return this.isLoggedIn();
  }

  seConnecter(): Promise<void> {
    this.login();
    return Promise.resolve();
  }

  private redirigerVersKeycloakLogin(): void {
    try {
      sessionStorage.clear();
      localStorage.removeItem('lumimind_demo_mode');
      localStorage.clear();
    } catch {
      // ignore storage errors during forced logout
    }

    if (this.isLocalDemoEnvironment()) {
      this.utilisateur = null;
      this.sessionInitialisee = false;
      window.location.href = `${window.location.origin}/redirect`;
      return;
    }

    if (this.keycloak && this.keycloak.authenticated) {
      void this.keycloak.logout({ redirectUri: `${window.location.origin}/redirect` });
      return;
    }

    const authUrl = `${environment.keycloak.url}/realms/${environment.keycloak.realm}/protocol/openid-connect/auth`;
    const params = new URLSearchParams({
      client_id: environment.keycloak.clientId,
      redirect_uri: `${window.location.origin}/redirect`,
      response_mode: 'fragment',
      response_type: 'code',
      scope: 'openid',
    });

    window.location.href = `${authUrl}?${params.toString()}`;
  }

  logout(): void {
    this.utilisateur = null;
    this.sessionInitialisee = false;
    this.redirigerVersKeycloakLogin();
  }

  getClientRoles(): string[] {
    if (this.isLocalDemoEnvironment()) {
      return ['manager'];
    }

    return this.keycloak.resourceAccess?.['lumimind']?.roles ?? [];
  }

  hasRole(role: string): boolean {
    return this.getClientRoles().includes(role);
  }

  getDisplayName(): string {
    const user = this.utilisateur ?? {};
    const fullName = [
      user['firstName'] ?? user['given_name'],
      user['lastName'] ?? user['family_name'],
    ].filter(Boolean).join(' ').trim();
    return user['name'] || fullName || user['preferred_username'] || user['username'] || 'Manager';
  }

  getFirstName(): string {
    const user = this.utilisateur ?? {};
    return user['firstName'] || user['given_name'] || this.getDisplayName().split(' ')[0] || 'Manager';
  }

  getMatricule(): string {
    const user = this.utilisateur ?? {};
    const matricule = user?.['preferred_username'] ?? user?.['username'];
    return Array.isArray(matricule) ? String(matricule[0] ?? '') : String(matricule ?? 'Non renseigne');
  }

  role(): string {
    const roles = this.getClientRoles();
    if (roles.includes('superadmin')) return 'superadmin';
    if (roles.includes('manager')) return 'manager';
    if (roles.includes('apprenant')) return 'apprenant';
    return '';
  }
}
