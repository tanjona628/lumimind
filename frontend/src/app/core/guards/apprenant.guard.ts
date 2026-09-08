import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Injectable({ providedIn: 'root' })
export class ApprenantGuard {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  peutActiver(): boolean {
    if (this.auth.role() === 'apprenant') {
      return true;
    }
    this.router.navigate(['/manager']);
    return false;
  }
}

export const apprenantGuard: CanActivateFn = () =>
  inject(ApprenantGuard).peutActiver();
