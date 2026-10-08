import { Component } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';

/** Écran de connexion : délègue l'authentification à Keycloak. */
@Component({
  selector: 'app-auth-page',
  standalone: true,
  templateUrl: './auth-page.component.html',
})
export class AuthPageComponent {
  erreur: string | null = null;

  constructor(
    public readonly authService: AuthService,
    private readonly router: Router,
  ) {}

  isSessionInitialized(): boolean {
    return this.authService.isSessionInitialized();
  }

  isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  seConnecter(): void {
    this.erreur = null;
    try {
      this.authService.login();
    } catch {
      this.erreur = 'Impossible de démarrer la connexion Keycloak.';
    }
  }

  ouvrirMonEspace(): void {
    const role = this.authService.role();

    if (role === 'admin') {
      this.router.navigate(['/admin']);
      return;
    }

    if (role === 'manager' || role === 'superadmin') {
      this.router.navigate(['/manager']);
      return;
    }

    if (role === 'apprenant') {
      this.router.navigate(['/apprenant']);
      return;
    }

    this.router.navigate(['/redirect']);
    // this.router.navigate(['/redirect'], { queryParams: { role } });
  }
}
