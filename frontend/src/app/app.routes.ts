import { Routes } from '@angular/router';
import { authRoutes } from './features/auth/auth.routes';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: '/auth' },
  {
    path: 'auth',
    loadComponent: () =>
      import('./layout/auth-layout/auth-layout.component').then(
        (m) => m.AuthLayoutComponent
      ),
    children: authRoutes,
  },
  {
    path: 'manager',
    loadComponent: () =>
      import('./layout/app-layout/app-layout.component').then(
        (m) => m.AppLayoutComponent
      ),
    loadChildren: () =>
      import('./features/manager/manager.routes').then((m) => m.managerRoutes),
  },
  {
    path: 'apprenant',
    loadComponent: () =>
      import('./layout/app-layout/app-layout.component').then(
        (m) => m.AppLayoutComponent
      ),
    loadChildren: () =>
      import('./features/apprenant/apprenant.routes').then(
        (m) => m.apprenantRoutes
      ),
  },
  { path: '**', redirectTo: '/auth' },
];
