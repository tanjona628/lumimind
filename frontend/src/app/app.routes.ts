import { Routes } from '@angular/router';

import { roleGuard } from './core/guards/role.guards';
import { UserComponent } from './pages/apprenant/apprenant';
import { ManagerComponent } from './pages/manager/manager';
import { RedirectComponent } from './pages/redirect/redirect.component';
import { SuperadminComponent } from './pages/superadmin/superadmin';
import { UnauthorizedComponent } from './pages/unauthorized/unauthorized.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'redirect' },
  { path: 'unauthorized', component: UnauthorizedComponent },
  { path: 'redirect', component: RedirectComponent },
  {
    path: 'superadmin',
    component: SuperadminComponent,
    canActivate: [roleGuard(['superadmin'])],
  },
  {
    path: 'manager',
    component: ManagerComponent,
    canActivate: [roleGuard(['manager'])],
  },
  {
    path: 'apprenant',
    component: UserComponent,
    canActivate: [roleGuard(['apprenant'])],
  },
];
