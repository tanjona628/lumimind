import { Routes } from '@angular/router';
import { apprenantGuard } from '../../core/guards/apprenant.guard';

export const apprenantRoutes: Routes = [
  {
    path: '',
    canActivate: [apprenantGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./tableau-de-bord/tableau-de-bord-apprenant.component').then(
            (m) => m.TableauDeBordApprenantComponent
          ),
      },
      {
        path: 'parcours',
        loadComponent: () =>
          import('./tableau-de-bord/tableau-de-bord-apprenant.component').then(
            (m) => m.TableauDeBordApprenantComponent
          ),
      },
      {
        path: 'catalogue',
        loadComponent: () =>
          import('./tableau-de-bord/components/grille-catalogue/grille-catalogue.component').then(
            (m) => m.GrilleCatalogueComponent
          ),
      },
      {
        path: 'cours/:id',
        loadComponent: () =>
          import('./lecteur-cours/lecteur-cours.component').then(
            (m) => m.LecteurCoursComponent
          ),
      },
      {
        path: 'quiz/:id',
        loadComponent: () =>
          import('./lecteur-quiz/lecteur-quiz.component').then(
            (m) => m.LecteurQuizComponent
          ),
      },
      {
        path: 'sondages',
        loadComponent: () =>
          import('./sondages/sondages-apprenant.component').then(
            (m) => m.SondagesApprenantComponent
          ),
      },
    ],
  },
];
