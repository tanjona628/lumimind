export const environment = {
  production: false,
  apiUrl: 'http://localhost:8000/api',
  keycloak: {
    url: 'http://192.168.12.170/keycloak',
    realm: 'luminess',
    clientId: 'lumimind',
    redirectUri: '/redirect'
  }
} as const;
