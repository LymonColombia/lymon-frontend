# Lyhost Frontend

Web app for **Lyhost**, a multi-tenant SaaS for hotel and property management.
One Angular app for three audiences: staff and owners run their tenant from the admin
back office, guests book units and experiences and pay from the guest portal, and anyone
can browse the public catalog.

**Stack:** Angular 21 · TypeScript · signals · Vitest · Playwright

## Quick start

### 1. Prerequisites

- **Node.js 20+**
- **pnpm** (don't use npm or yarn in this repo)
- Optional: the [backend](https://github.com/LymonColombia/lymon-backend) running
  locally, if you need to change API data or test against your own database

### 2. Install dependencies

```bash
git clone https://github.com/Lymonoficial/lymon-frontend.git
# or over SSH: git clone git@github.com:Lymonoficial/lymon-frontend.git
cd lymon-frontend
pnpm install
```

### 3. Pick the API

The app always calls the relative `/api`, in every environment (`apiUrl` in
`src/environments/`). What answers it depends on where the app runs:

| Where | `/api` goes to |
|---|---|
| `pnpm start` | `proxy.conf.mjs`: a local backend on `http://localhost:3000` by default |
| Netlify (until the AWS cutover) | Render, via the proxy rule in `netlify.toml` |
| AWS | the API on the shared instance, via CloudFront |

For a local backend, follow the
[backend README](https://github.com/LymonColombia/lymon-backend#quick-start) and run
`pnpm start`. To use the shared development backend on Render instead, nothing else to run:

```bash
API_TARGET=https://lymon-backend-development.onrender.com pnpm start
```

`.env` is only for the e2e tests:

```bash
cp .env.example .env
```

| Variable | Needed locally? | What it does |
|---|---|---|
| `MANAGER_EMAIL`, `MANAGER_PASSWORD` | only for Playwright | Staff account that `tests/auth.setup.ts` logs in with |

### 4. Start the app

```bash
pnpm start
```

When the log shows `Local: http://localhost:4200/`, the app is up. It reloads on save.

### 5. Try it

| Area | URL | Account |
|---|---|---|
| Public catalog | http://localhost:4200/lyhost | none |
| Admin back office (staff) | http://localhost:4200/login | a staff account of the development login; create one at `/register` |
| Guest portal | http://localhost:4200/guest/login | a guest account |

Against a local backend, the guest portal accepts the account it seeds: `dev.guest@lymon.local`, with password
`DevPassword123!`. The admin's sign-in is a separate system, so it doesn't know the seeded `dev.owner@lymon.local`.

### Everyday commands

```bash
pnpm start                    # dev server on localhost:4200
pnpm lint                     # ESLint (angular-eslint)
pnpm run build                # production build
pnpm test                     # unit tests (Vitest)
pnpm test:cov:scope           # coverage for the files Sonar tracks

pnpm exec playwright test     # e2e tests, against https://lyhost.netlify.app
pnpm cy:open                  # Cypress, interactive
```

### Troubleshooting

- **The first request hangs for a while**: the shared Render backend may be waking up.
  Wait, or point `apiUrl` at a local backend.
- **Every request fails with a network or CORS error**: the backend in `apiUrl` isn't
  running. With a local backend, check that `pnpm dev` is up in `lymon-backend`.
- **Sent back to the login page with `?sessionExpired=true`**: the refresh token has
  expired or belongs to another backend. Log in again. If you switched `apiUrl`, clear the
  `lymon_*` keys from local storage first.
- **Playwright fails at the `setup` project**: `.env` is missing, or its credentials don't
  work on https://lyhost.netlify.app.

## Documentation

- [Architecture](docs/architecture/README.md), [data flows](docs/architecture/data-flows.md) and
  [components](docs/architecture/ui.md)
- [Signing in with the Lymon account](docs/architecture/lymon-account.md)
- [Decisions (ADRs)](docs/adr/)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow from Jira ticket to merged PR.
