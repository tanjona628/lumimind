// src/app/pages/user/user.component.ts
import { Component } from '@angular/core';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-user',
  standalone: true,
  template: `
    <div style="padding: 2rem; background-color: #d1ecf1; border-radius: 8px;">
      <h1>👤 Espace Utilisateur</h1>
      <p>Bienvenue dans votre espace utilisateur.</p>
      <button (click)="authService.logout()">Se déconnecter</button>
    </div>
  `,
})
export class UserComponent {
  constructor(public authService: AuthService) {}
}
