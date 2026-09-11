import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Injectable({ providedIn: 'root' })
export class ManagerGuard {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  peutActiver(): boolean {
    if (this.auth.role() === 'manager' || this.auth.role() === 'superadmin') {
      return true;
    }
    this.router.navigate(['/apprenant']);
    return false;
  }
}

export const managerGuard: CanActivateFn = () => inject(ManagerGuard).peutActiver();
