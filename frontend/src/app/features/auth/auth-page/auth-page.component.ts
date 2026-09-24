import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../services/auth/auth.service';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  template: `
    <main class="flex min-h-screen items-center justify-center bg-[#F6F8F7] p-[20px]">
      <div class="w-full max-w-[440px] rounded-card border border-line bg-white p-[26px] shadow-lg2">
        <div class="mb-[18px] flex items-center gap-[12px]">
          <span class="grid h-[38px] w-[38px] place-items-center rounded-[11px] bg-[#AFECC8] font-extrabold text-[#1E1E1E]">LM</span>
          <div>
            <strong class="block text-[15px] font-extrabold tracking-[-0.02em]">LumiMind</strong>
            <span class="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">Plateforme de formation</span>
          </div>
        </div>
        <h1 class="m-0 text-[20px] font-extrabold tracking-[-0.02em]">Connexion à LumiMind</h1>
        <p class="mt-[6px] text-[13px] text-muted">Connectez-vous pour accéder à votre espace.</p>
        <button type="button" class="mt-[18px] w-full rounded-cardSm bg-[#1E1E1E] px-[16px] py-[11px] font-bold text-white shadow-sm2 transition hover:bg-[#2E2E2E]" (click)="seConnecter()">Se connecter</button>
        @if (erreur) {
          <p class="mt-[12px] rounded-cardSm border border-lineStrong bg-surface2 px-[12px] py-[10px] text-[12.5px] font-semibold text-ink" role="alert">{{ erreur }}</p>
        }
      </div>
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

