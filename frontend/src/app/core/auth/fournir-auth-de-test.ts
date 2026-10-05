import { EnvironmentProviders, Provider } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import Keycloak from 'keycloak-js';

/**
 * Fournit les dépendances dont les composants ont besoin hors application
 * (Keycloak, HttpClient) sans déclencher de connexion réelle.
 */
export function fournirAuthDeTest(): (Provider | EnvironmentProviders)[] {
  return [
    provideHttpClient(),
    { provide: Keycloak, useValue: { authenticated: false, resourceAccess: {} } },
  ];
}
