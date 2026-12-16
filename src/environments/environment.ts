// Set by `ng serve --define LOCAL_AUTH=true`: sign in with the API's email+password login
// instead of Cognito, for a local backend that runs without COGNITO_* (see pnpm start:local).
declare const LOCAL_AUTH: boolean | undefined;

export const environment = {
  production: false,
  localAuth: typeof LOCAL_AUTH !== 'undefined' && LOCAL_AUTH,
  // ng serve proxies /api to the backend: see proxy.conf.mjs.
  apiUrl: '/api',
  auth: {
    endpoint: '/auth',
  },
  // Shared Lymon login, dev pool (lymon-infra: lymon-dev-auth). Its client only accepts localhost:4200.
  cognito: {
    loginUrl: 'https://lymon-dev.auth.us-east-1.amazoncognito.com',
    clientId: '2ekak6bcnir6odo2rf9eujfkn3',
  },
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
};
