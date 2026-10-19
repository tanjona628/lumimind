import { Routes } from '@angular/router';

import { roleGuard } from './core/guards/role.guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'redirect' },
  {
    path: 'unauthorized',
    loadComponent: () =>
      import('./pages/unauthorized/unauthorized.component').then((module) => module.UnauthorizedComponent),
  },
  {
    path: 'redirect',
    loadComponent: () =>
      import('./pages/redirect/redirect.component').then((module) => module.RedirectComponent),
  },
  {
    path: 'admin',
    loadComponent: () => import('./pages/manager/manager').then((module) => module.ManagerComponent),
    canActivate: [roleGuard(['admin'])],
  },
  {
    path: 'manager',
    loadComponent: () => import('./pages/manager/manager').then((module) => module.ManagerComponent),
    canActivate: [roleGuard(['manager'])],
  },
  {
    path: 'apprenant',
    loadComponent: () => import('./pages/apprenant/apprenant').then((module) => module.UserComponent),
    canActivate: [roleGuard(['apprenant'])],
  },
];
