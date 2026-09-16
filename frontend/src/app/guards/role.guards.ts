// src/app/guards/role.guard.ts
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';

export const roleGuard = (allowedRoles: string[]): CanActivateFn => {
  return async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    await authService.initialiserSession();

    // 1. Si non connecté, envoie vers le login Keycloak
    if (!authService.isLoggedIn()) {
      authService.login();
      return false;
    }

    // 2. Vérification des rôles client
    const userRoles = authService.getClientRoles();
    const hasPermission = allowedRoles.some((role) => userRoles.includes(role));

    if (hasPermission) {
      return true;
    }

    // 3. Si connecté mais sans le bon rôle
    router.navigate(['/unauthorized']);
    return false;
  };
};
