import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../auth/auth.service';

/**
 * Autorise la route si l'utilisateur possède au moins un des rôles attendus.
 * Le rôle superadmin est toujours accepté sur les zones métier, comme le fait
 * le backend (`RoleChecker(["manager", "superadmin"])`).
 */
export const roleGuard = (allowedRoles: string[]): CanActivateFn => {
  return async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    await authService.initialiserSession();

    if (!authService.isLoggedIn()) {
      authService.login();
      return false;
    }

    const roles = authService.getClientRoles();
    const autorise = roles.includes('superadmin') || allowedRoles.some((role) => roles.includes(role));

    if (!autorise) {
      router.navigate(['/unauthorized']);
    }

    return autorise;
  };
};
