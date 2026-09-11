import {
  provideKeycloak,
  createInterceptorCondition,
  IncludeBearerTokenCondition,
  INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
  withAutoRefreshToken,
  AutoRefreshTokenService,
  UserActivityService
} from 'keycloak-angular';

// Send bearer token according to the validator pattern
const localhostCondition = createInterceptorCondition<IncludeBearerTokenCondition>({
  urlPattern: /^(http:\/\/localhost:8000)(\/.*)?$/i,
  bearerPrefix: 'Bearer'
});

export const provideKeycloakAngular = () =>
  provideKeycloak({
    config: {
      realm: 'luminess',
      url: 'http://192.168.12.170/keycloak',
      clientId: 'lumimind'
    },
    ...(typeof window === 'undefined' ? {} : {
      initOptions: {
        onLoad: 'login-required' as const,
        checkLoginIframe: false,
        silentCheckSsoFallback: false,
        redirectUri: `${getApplicationOrigin()}/`
      }
    }),
    features: [
      withAutoRefreshToken({
        onInactivityTimeout: 'logout',
        sessionTimeout: 30000
      })
    ],
    providers: [
      AutoRefreshTokenService,
      UserActivityService,
      {
        provide: INCLUDE_BEARER_TOKEN_INTERCEPTOR_CONFIG,
        useValue: [localhostCondition]
      }
    ]
  });

function getApplicationOrigin(): string {
  return typeof window   === 'undefined' ? 'http://localhost:4200' : window.location.origin;
}
