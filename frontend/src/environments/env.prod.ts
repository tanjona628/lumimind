export const environment = {
  production: true,
  apiUrl: '/api',
  keycloak: {
    url: 'http://192.168.12.170/keycloak',
    realm: 'luminess',
    clientId: 'lumimind'
  }
} as const;
