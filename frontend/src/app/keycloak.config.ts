import {
  provideKeycloak,
  createInterceptorCondition,
  IncludeBearerTokenCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  withAutoRefreshToken,
  AutoRefreshTokenService,
  UserActivityService
} from 'keycloak-angular';
import Keycloak from 'keycloak-js';
import { environment } from '../environments/env.dev';

const apiCondition = createInterceptorCondition<IncludeBearerTokenCondition>({
  urlPattern: new RegExp(
    `^${environment.apiUrl.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}(\\/.*)?$`,
    'i'
  ),
  bearerPrefix: 'Bearer'
});

export const provideKeycloakAngular = () => {
  const isLocalDemo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1';

  if (isLocalDemo) {
    return [
      {
        provide: Keycloak,
        useFactory: () => Object.assign(new Keycloak({
          realm: environment.keycloak.realm,
          url: environment.keycloak.url,
          clientId: environment.keycloak.clientId,
        }), {
          authenticated: true,
          authServerUrl: environment.keycloak.url,
          realm: environment.keycloak.realm,
          clientId: environment.keycloak.clientId,
          resourceAccess: { lumimind: { roles: ['manager'] } },
          login: async () => undefined,
          logout: async () => {
            sessionStorage.clear();
            localStorage.removeItem('lumimind_demo_mode');
            localStorage.clear();
            window.location.href = `${window.location.origin}${environment.keycloak.redirectUri}`;
          },
          loadUserProfile: async () => ({
            firstName: 'Demo',
            lastName: 'Manager',
            username: 'demo-manager',
            preferred_username: 'demo-manager',
            name: 'Demo Manager',
          }),
        }),
      },
    ];
  }

  return provideKeycloak({
    config: {
      realm: environment.keycloak.realm,
      url: environment.keycloak.url,
      clientId: environment.keycloak.clientId
    },
    ...(typeof window === 'undefined'
      ? {}
      : {
          initOptions: {
            onLoad: 'check-sso' as const,
            checkLoginIframe: false,
            redirectUri: `${window.location.origin}${environment.keycloak.redirectUri}`,
          },
        }),
    features: [
      withAutoRefreshToken({
        onInactivityTimeout: 'logout',
        sessionTimeout: 1200000
      })
    ],
    providers: [
      AutoRefreshTokenService,
      UserActivityService,
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [apiCondition]
      }
    ]
  });
};
