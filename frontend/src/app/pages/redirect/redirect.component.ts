import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';

/** Redirige l'utilisateur vers l'espace correspondant à ses rôles Keycloak. */
@Component({
  selector: 'app-redirect',
  standalone: true,
  templateUrl: './redirect.component.html',
  styleUrl: './redirect.component.css',
})
export class RedirectComponent implements OnInit {
  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
  ) {}

  async ngOnInit(): Promise<void> {
    await this.authService.initialiserSession();

    if (!this.authService.isLoggedIn()) {
      this.authService.login();
      return;
    }

    const roles = this.authService.getClientRoles();
    const destination = roles.includes('admin')
      ? '/admin'
      : roles.includes('superadmin')
        ? '/superadmin'
        : roles.includes('manager')
          ? '/manager'
          : roles.includes('apprenant')
            ? '/apprenant'
            : '/unauthorized';

    this.router.navigateByUrl(destination);
  }
}
