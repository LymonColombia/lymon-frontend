// `ng serve` forwards /api to a backend, the way CloudFront does in production, so the app
// always calls the relative /api. Local backend by default; for the shared one:
//   API_TARGET=https://lymon-backend-development.onrender.com pnpm start
// The prefix is stripped so this works whether or not the backend serves /api routes.
export default {
  '/api': {
    target: process.env.API_TARGET ?? 'http://localhost:3000',
    changeOrigin: true,
    pathRewrite: { '^/api': '' },
  },
};
