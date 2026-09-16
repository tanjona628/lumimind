// src/app/pages/home/home.component.ts
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div style="padding: 2rem;">
      <h1>Bienvenue sur l'application, Manager</h1>

      <div *ngIf="!authService.isLoggedIn()">
        <p>Vous n'êtes pas connecté.</p>
        <button (click)="authService.login()">Se connecter</button>
      </div>

      <div *ngIf="authService.isLoggedIn()">
        <p>Vous êtes déjà connecté !</p>
        <a href="/redirect">Accéder à mon espace</a>
        <button type="button" (click)="authService.logout()">Se déconnecter</button>
      </div>
    </div>
  `,
})
export class ManagerComponent {
  constructor(public authService: AuthService) {}
}
