import { Routes } from '@angular/router';
import { managerGuard } from '../../core/guards/manager.guard';

export const managerRoutes: Routes = [
  {
    path: '',
    canActivate: [managerGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./tableau-de-bord/tableau-de-bord-manager.component').then(
            (m) => m.TableauDeBordManagerComponent
          ),
      },
      {
        path: 'cours',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./cours/catalog-view/catalog-view.component').then(
                (m) => m.CatalogViewComponent
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./cours/detail-view/detail-view.component').then(
                (m) => m.DetailViewComponent
              ),
          },
        ],
      },
      {
        path: 'creation',
        loadComponent: () =>
          import('./creation-cours/creation-cours.component').then(
            (m) => m.CreationCoursComponent
          ),
      },
      {
        path: 'validation-n1',
        loadComponent: () =>
          import('./validation-n1/validation-n1.component').then(
            (m) => m.ValidationN1Component
          ),
      },
      {
        path: 'evaluation-ia',
        loadComponent: () =>
          import('./moteur-evaluation/moteur-evaluation.component').then(
            (m) => m.MoteurEvaluationComponent
          ),
      },
      {
        path: 'validation-n2',
        loadComponent: () =>
          import('./validation-n2/validation-n2.component').then(
            (m) => m.ValidationN2Component
          ),
      },
      {
        path: 'planification',
        loadComponent: () =>
          import('./planification/planification.component').then(
            (m) => m.PlanificationComponent
          ),
      },
      {
        path: 'publication',
        loadComponent: () =>
          import('./publication/publication.component').then(
            (m) => m.PublicationComponent
          ),
      },
      {
        path: 'inscription',
        loadComponent: () =>
          import('./inscription/inscription.component').then(
            (m) => m.InscriptionComponent
          ),
      },
      {
        path: 'sondages',
        loadComponent: () =>
          import('./sondages/sondages-manager.component').then(
            (m) => m.SondagesManagerComponent
          ),
      },
    ],
  },
];
