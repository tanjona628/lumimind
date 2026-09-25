// src/app/services/auth.service.ts
import { Injectable } from '@angular/core';
import Keycloak from 'keycloak-js';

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

    const host = window.location.hostname;
    const isLocalNetworkHost = host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.') || host.startsWith('172.');
    if (isLocalNetworkHost) {
      localStorage.setItem('lumimind_demo_mode', '1');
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

  logout(): void {
    if (this.isLocalDemoEnvironment()) {
      this.utilisateur = null;
      localStorage.removeItem('lumimind_demo_mode');
      return;
    }

    void this.keycloak.logout({ redirectUri: window.location.origin });
    this.utilisateur = null;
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
