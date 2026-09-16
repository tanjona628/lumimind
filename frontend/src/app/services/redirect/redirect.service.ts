// src/app/pages/redirect/redirect.component.ts
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-redirect',
  standalone: true,
  template: `
    <div style="padding: 2rem; text-align: center;">
      <p>Analyse de vos droits et redirection en cours...</p>
    </div>
  `,
})
export class RedirectComponent implements OnInit {
  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    await this.authService.initialiserSession();

    if (!this.authService.isLoggedIn()) {
      this.authService.login();
      return;
    }

    const roles = this.authService.getClientRoles();

    // Le manager est prioritaire si plusieurs rôles sont présents.
    if (roles.includes('manager') || roles.includes('superadmin')) {
      this.router.navigate(['/manager']);
    } else if (roles.includes('apprenant')) {
      this.router.navigate(['/apprenant']);
    } else {
      this.router.navigate(['/unauthorized']);
    }
  }
}
