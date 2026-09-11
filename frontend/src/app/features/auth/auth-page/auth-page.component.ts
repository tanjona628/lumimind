import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  templateUrl: './auth-page.component.html',
  styleUrl: './auth-page.component.scss',
})
export class AuthPageComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    const role = this.auth.role();
    if (role === 'manager' || role === 'superadmin') {
      void this.router.navigate(['/manager']);
    } else if (role === 'apprenant') {
      void this.router.navigate(['/apprenant']);
    }
  }

  seConnecter(): void {
    void this.auth.seConnecter();
  }

  get erreur(): string | null {
    return this.auth.erreur();
  }
}
