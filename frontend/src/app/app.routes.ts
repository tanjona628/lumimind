import { Routes } from '@angular/router';

import { roleGuard, roleRedirectGuard } from './core/guards/role.guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'redirect' },
  {
    path: 'unauthorized',
    loadComponent: () =>
      import('./pages/unauthorized/unauthorized.component').then(
        (module) => module.UnauthorizedComponent,
      ),
  },
  {
    path: 'redirect',
    pathMatch: 'full',
    canActivate: [roleRedirectGuard],
    loadComponent: () =>
      import('./pages/redirect/redirect.component').then((module) => module.RedirectComponent),
  },
  {
    path: 'admin',
    loadComponent: () =>
      import('./pages/manager/manager').then((module) => module.ManagerComponent),
    canActivate: [roleGuard(['admin'])],
  },
  {
    path: 'manager',
    loadComponent: () =>
      import('./pages/manager/manager').then((module) => module.ManagerComponent),
    canActivate: [roleGuard(['manager', 'reclamation_responsable'])],
  },
  {
    path: 'apprenant/sondages/:surveyId',
    loadComponent: () =>
      import('./pages/apprenant/survey-response-page.component').then(
        (module) => module.SurveyResponsePageComponent,
      ),
    canActivate: [roleGuard(['apprenant', 'manager', 'admin'])],
  },
  {
    path: 'apprenant/cours/:courseId',
    loadComponent: () =>
      import('./pages/apprenant/course-reading-page/course-reading-page.component').then(
        (module) => module.CourseReadingPageComponent,
      ),
    canActivate: [roleGuard(['apprenant'])],
  },
  {
    path: 'apprenant',
    loadComponent: () =>
      import('./pages/apprenant/apprenant').then((module) => module.UserComponent),
    canActivate: [roleGuard(['apprenant'])],
  },
];
