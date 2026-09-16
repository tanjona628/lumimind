// src/app/app.routes.ts
import { Routes } from '@angular/router';
import { Component } from '@angular/core';
import { RedirectComponent } from './services/redirect/redirect.service';
import { roleGuard } from './guards/role.guards';
import { UserComponent } from './pages/apprenant/apprenant';
import { ManagerComponent } from './pages/manager/manager';

@Component({
  selector: 'app-unauthorized',
  standalone: true,
  template: `
    <div style="padding: 2rem; text-align: center;">
      <h2>Accès non autorisé</h2>
      <p>Vous n'avez pas les droits nécessaires pour accéder à cette page.</p>
    </div>
  `,
})
export class UnauthorizedComponent {}

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'redirect' },
  {
    path: 'unauthorized',
    component: UnauthorizedComponent,
  },
  { path: 'redirect', component: RedirectComponent },
  // Espace réservé aux rôles manager et superadmin.
  {
    path: 'manager',
    component: ManagerComponent,
    canActivate: [roleGuard(['manager', 'superadmin'])],
  },

  // Espace réservé au rôle apprenant.
  {
    path: 'apprenant',
    component: UserComponent,
    canActivate: [roleGuard(['apprenant'])],
  },

];
