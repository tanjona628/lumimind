import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  peutActiver(): boolean {
    if (this.auth.estConnecte()) {
      return true;
    }
    this.router.navigate(['/auth']);
    return false;
  }
}

export const authGuard: CanActivateFn = () => inject(AuthGuard).peutActiver();
