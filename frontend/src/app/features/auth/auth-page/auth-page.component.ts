import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../services/auth/auth.service';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  template: `
    <main class="auth-page">
      <h1>Connexion à LumiMind</h1>
      <p>Connectez-vous pour accéder à votre espace.</p>
      <button type="button" (click)="seConnecter()">Se connecter</button>
      @if (erreur) {
        <p role="alert">{{ erreur }}</p>
      }
    </main>
  `,
})
export class AuthPageComponent {
  erreur: string | null = null;

  constructor(
    public authService: AuthService,
    private router: Router,
  ) {}

  initialisationTerminee(): boolean {
    return this.authService.initialisationTerminee();
  }

  estConnecte(): boolean {
    return this.authService.estConnecte();
  }

  async seConnecter(): Promise<void> {
    try {
      await this.authService.seConnecter();
    } catch (error) {
      this.erreur = 'Impossible de démarrer la connexion Keycloak.';
      console.error(error);
    }
  }

  ouvrirMonEspace(): void {
    const role = this.authService.role();

    if (role === 'manager' || role === 'superadmin') {
      this.router.navigate(['/manager']);
      return;
    }

    if (role === 'apprenant') {
      this.router.navigate(['/apprenant']);
      return;
    }

    this.router.navigate(['/redirect']);
  }
}

