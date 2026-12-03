export const environment = {
  production: true,
  apiUrl: '/lumimind/api',
  keycloak: {
    url: 'https://192.168.12.170/keycloak-tls',
    realm: 'luminess',
    clientId: 'lumimind',
    redirectUri: '/lumimind/redirect'
  }
} as const;
