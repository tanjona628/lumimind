import { Injectable, inject, signal } from '@angular/core';
import { KeycloakService } from 'keycloak-angular';
import { Role } from '../models/role.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly keycloak = inject(KeycloakService, { optional: true });
  private readonly utilisateurRole = signal<Role | null>(null);
  private readonly messageErreur = signal<string | null>(null);

  readonly role = this.utilisateurRole.asReadonly();
  readonly estConnecte = signal(this.keycloak?.isLoggedIn() ?? false);
  readonly erreur = this.messageErreur.asReadonly();

  constructor() {
    this.actualiserSession();
  }

  async seConnecter(): Promise<void> {
    this.messageErreur.set(null);
    if (!this.keycloak) {
      this.messageErreur.set('Keycloak n\'est pas disponible.');
      return;
    }

    try {
      await this.keycloak.login({ redirectUri: `${window.location.origin}/` });
    } catch (erreur) {
      console.error('Connexion Keycloak impossible', erreur);
      this.messageErreur.set(
        'Connexion Keycloak impossible. Vérifie la configuration CORS du client lumimind.'
      );
    }
  }

  async seDeconnecter(): Promise<void> {
    this.utilisateurRole.set(null);
    this.estConnecte.set(false);
    if (this.keycloak) {
      await this.keycloak.logout(window.location.origin);
    }
  }

  async actualiserToken(minValidity = 30): Promise<boolean> {
    if (!this.keycloak?.isLoggedIn()) {
      this.estConnecte.set(false);
      return false;
    }

    try {
      await this.keycloak.updateToken(minValidity);
      this.actualiserSession();
      return true;
    } catch (erreur) {
      console.error('Actualisation du token Keycloak impossible', erreur);
      this.estConnecte.set(false);
      this.utilisateurRole.set(null);
      return false;
    }
  }

  actualiserSession(): void {
    const connecte = this.keycloak?.isLoggedIn() ?? false;
    this.estConnecte.set(connecte);
    if (!connecte) {
      this.utilisateurRole.set(null);
      return;
    }

    const roles = this.keycloak?.getUserRoles() ?? [];
    this.utilisateurRole.set(
      roles.includes('superadmin')
        ? 'superadmin'
        : roles.includes('manager')
          ? 'manager'
          : roles.includes('apprenant')
            ? 'apprenant'
            : null
    );
  }
}
