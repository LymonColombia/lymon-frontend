export const environment = {
  production: true,
  // Same origin: CloudFront sends /api/* to the backend on AWS; netlify.toml proxies it until cutover.
  apiUrl: '/api',
  auth: {
    endpoint: '/auth',
  },
  // Shared Lymon login (lymon-infra: auth stack + lyhost's app client).
  cognito: {
    loginUrl: 'https://auth.lymon.com.co',
    clientId: '5ild2g7adu1g6531esokkc1fi7',
  },
  // The Lymon account: one sign-in, profile and workspaces for every Lymon product.
  lymonAccountUrl: 'https://account.lymon.com.co',
  user: {
    endpoint: '/user',
  },
  incidentReport: {
    endpoint: '/incident-reports',
  },
  tenant: {
    endpoint: '/tenant',
  },
  properties: {
    endpoint: '/properties',
  },
  reservations: {
    endpoint: '/reservations',
  },
  units: {
    endpoint: '/units',
    unitDetailEndpoint: '/units/unit',
  },
  experiences: {
    endpoint: '/experiences',
  },
  storage: {
    endpoint: '/storage/presigned-url',
  },
  guestAuth: {
    endpoint: '/guest/auth',
  },
  plans: {
    endpoint: '',
  },
  audit: {
    endpoint: '/audit',
  },
  crm: {
    endpoint: '/crm',
    guestsEndpoint: '/guests',
  },
  shifts: {
    endpoint: '/shifts',
  },
  suppliers: {
    endpoint: '/suppliers',
  },
  guestExperiences: {
    endpoint: '/guest/experiences',
  },
  guests: {
    endpoint: '/guests',
  },
  guestReservations: {
    endpoint: '/guest-reservations',
  }
};