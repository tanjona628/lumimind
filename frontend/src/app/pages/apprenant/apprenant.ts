// src/app/pages/user/user.component.ts
import { Component } from '@angular/core';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-user',
  standalone: true,
  template: `
    <div class="flex min-h-screen items-center justify-center bg-[#F6F8F7] p-[20px]">
      <div class="w-full max-w-[440px] rounded-card border border-line bg-white p-[24px] shadow-lg2">
        <div class="mb-[16px] flex items-center gap-[12px]">
          <span class="grid h-[38px] w-[38px] place-items-center rounded-[11px] bg-[#AFECC8] font-extrabold text-[#1E1E1E]">LM</span>
          <div>
            <strong class="block text-[15px] font-extrabold tracking-[-0.02em]">LumiMind</strong>
            <span class="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">Espace apprenant</span>
          </div>
        </div>
        <h1 class="m-0 text-[20px] font-extrabold tracking-[-0.02em]">Espace Utilisateur</h1>
        <p class="mt-[6px] text-[13px] text-muted">Bienvenue dans votre espace utilisateur.</p>
        <button class="mt-[18px] w-full rounded-cardSm bg-[#AFECC8] px-[16px] py-[10px] font-bold text-[#1E1E1E] shadow-sm2" (click)="authService.logout()">Se déconnecter</button>
      </div>
    </div>
  `,
})
export class UserComponent {
  constructor(public authService: AuthService) {}
}
