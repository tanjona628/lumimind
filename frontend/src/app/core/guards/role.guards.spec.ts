import { dashboardUrlForRoles } from './role.guards';

describe('dashboardUrlForRoles', () => {
  it('sends administrators and superadministrators to the admin dashboard', () => {
    expect(dashboardUrlForRoles(['admin'])).toBe('/admin');
    expect(dashboardUrlForRoles(['superadmin'])).toBe('/admin');
  });

  it('sends managers and learners to their dashboards', () => {
    expect(dashboardUrlForRoles(['manager'])).toBe('/manager');
    expect(dashboardUrlForRoles(['reclamation_responsable'])).toBe('/manager');
    expect(dashboardUrlForRoles(['apprenant'])).toBe('/apprenant');
  });

  it('prefers the most privileged dashboard when roles overlap', () => {
    expect(dashboardUrlForRoles(['apprenant', 'manager', 'admin'])).toBe('/admin');
  });

  it('sends users without an application role to unauthorized', () => {
    expect(dashboardUrlForRoles([])).toBe('/unauthorized');
  });
});
