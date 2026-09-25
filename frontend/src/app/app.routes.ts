// src/app/app.routes.ts
// Routeur principal de l'application.
// Chaque chemin correspond à un rôle ou à une vue métier spécifique.
import { Routes } from '@angular/router';
import { Component } from '@angular/core';
import { RedirectComponent } from './services/redirect/redirect.service';
import { roleGuard } from './guards/role.guards';
import { UserComponent } from './pages/apprenant/apprenant';
import { ManagerComponent } from './pages/manager/manager';
import { SuperadminComponent } from './pages/superadmin/superadmin';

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
  // Redirection par défaut vers le composant de routage métier.
  { path: '', pathMatch: 'full', redirectTo: 'redirect' },

  // Page affichée lorsqu'un rôle n'a pas accès à une zone.
  {
    path: 'unauthorized',
    component: UnauthorizedComponent,
  },

  // Point d'entrée partagé pour la redirection selon le rôle utilisateur.
  { path: 'redirect', component: RedirectComponent },
  {
    path: 'superadmin',
    component: SuperadminComponent,
    canActivate: [roleGuard(['superadmin'])],
  },
  // Espace réservé au rôle manager.
  {
    path: 'manager',
    component: ManagerComponent,
    canActivate: [roleGuard(['manager'])],
  },

  // Espace réservé au rôle apprenant.
  {
    path: 'apprenant',
    component: UserComponent,
    canActivate: [roleGuard(['apprenant'])],
  },

];
