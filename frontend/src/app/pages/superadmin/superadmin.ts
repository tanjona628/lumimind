import { Component } from '@angular/core';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-superadmin',
  standalone: true,
  template: `
    <main style="padding: 2rem;">
      <h1>Bienvenue dans l'espace Superadmin</h1>
      <p>Vous disposez des droits d'administration globale.</p>
      <button type="button" (click)="authService.logout()">Se déconnecter</button>
    </main>
  `,
})
export class SuperadminComponent {
  constructor(public authService: AuthService) {}
}
