// src/app/services/auth.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly API_URL = 'http://localhost:8000/api/auth';
  private utilisateur: Record<string, any> | null = null;
  private sessionInitialisee = false;

  constructor(private http: HttpClient) {}

  isLoggedIn(): boolean {
    return this.utilisateur !== null;
  }

  login(): void {
    window.location.href = `${this.API_URL}/login`;
  }

  async initialiserSession(): Promise<void> {
    try {
      this.utilisateur = await firstValueFrom(
        this.http.get<Record<string, any>>(`${this.API_URL}/me`, { withCredentials: true }),
      );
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
    window.location.href = `${this.API_URL}/logout`;
    this.utilisateur = null;
  }

  getClientRoles(): string[] {
    const clientRoles = this.utilisateur?.['resource_access']?.['lumimind']?.['roles'] ?? [];
    const realmRoles = this.utilisateur?.['realm_access']?.['roles'] ?? [];
    const groups = this.utilisateur?.['groups'] ?? [];
    const groupRoles = groups.map((group: string) => {
      if (group === '/manager') return 'manager';
      if (group === '/apprenant') return 'apprenant';
      if (group === '/superadmin') return 'superadmin';
      return '';
    });

    return [...new Set([...clientRoles, ...realmRoles, ...groupRoles].filter(Boolean))];
  }

  hasRole(role: string): boolean {
    return this.getClientRoles().includes(role);
  }

  role(): string {
    const roles = this.getClientRoles();
    if (roles.includes('superadmin')) return 'superadmin';
    if (roles.includes('manager')) return 'manager';
    if (roles.includes('apprenant')) return 'apprenant';
    return '';
  }
}
