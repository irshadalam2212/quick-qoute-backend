# QuickQuote backend

API for QuickQuote: quotations, invoices and payments for construction and interior contractors. Each business gets its own workspace, and a workspace can have a team.

Stack: Node.js 20+, Express 5, TypeScript, Prisma 6 (MySQL), optional Redis.

## Quick start

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env        # then fill in the values (see Configuration)
npm run migrate             # apply database migrations
npm run seed                # units of measure and default categories
npm run dev                 # http://localhost:4321 (or PORT)
```

| Script | What it does |
|---|---|
| `npm run dev` | Start with auto-reload |
| `npm run build` / `npm start` | Compile to `dist/` and run it |
| `npm run typecheck` | TypeScript check (source, tests and scripts) |
| `npm test` / `npm run test:unit` | Unit tests (no database needed) |
| `npm run test:integration` | Integration tests against `DATABASE_URL` (see Tests) |
| `npm run smoke -- <api url>` | Post-deploy check of a running API (see Smoke test) |
| `npm run migrate` | `prisma migrate deploy` |
| `npm run platform-admin -- <list \| grant EMAIL \| revoke EMAIL>` | Manage platform admins (see below) |

## Configuration

Copy `.env.example`; it documents every variable. The important ones:

- `DATABASE_URL`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` are required. The two secrets must differ; the server refuses to start otherwise.
- `NODE_ENV`: anything other than `development` or `test` is treated as **production** (secure cookies, no stack traces). A missing value therefore fails safe.
- `CORS_ORIGIN`: comma-separated list of exact frontend origins. `*` is ignored on purpose, because cookies are used.
- `TRUST_PROXY`: number of reverse proxies in front of the API (defaults to 1 in production). Without it every client looks like the proxy and shares one rate limit.
- `COOKIE_SAMESITE`: defaults to `none` in production (always sent with `Secure`) and `lax` locally.
- `REDIS_URL` is optional (see Rate limiting). Cloudinary and Gemini keys are only needed for image upload and AI descriptions; those features return 503 when unconfigured.

Never commit `.env`. It is git-ignored.

## How authentication works

- Login returns a short-lived **access token** in the response body. Clients send it as `Authorization: Bearer ...`. Cookies are **not** accepted for access, which rules out CSRF on normal API calls.
- The **refresh token** is an `HttpOnly` cookie scoped to `/api/v1/auth`, never in a response body. `POST /auth/refresh-token` rotates it on every use; replaying an old one fails.
- **Stolen-token detection:** each refresh token carries the id of its session. If a token that was already used is presented again more than 10 seconds after it was rotated, the whole session is ended (the real owner is signed out too) and an `auth.refresh_token_reuse` entry is written to the audit log. Within 10 seconds the replay is treated as two tabs racing: it is refused, but the session survives. Only that one session is affected, not the person's other devices.
- `POST /auth/refresh-token` and `/auth/logout` reject browser requests from origins not in `CORS_ORIGIN`.
- **Run frontend and API on one site.** If they are on different *sites* (for example `*.netlify.app` and `*.onrender.com`), the refresh cookie is a third-party cookie. Safari and strict-mode Firefox block those, so users get signed out on reload. Two ways to avoid it:
  1. **Proxy through the frontend host (works with the URLs you already have).** The frontend repo ships a Netlify rule that forwards `/api/*` to this API. Build the frontend with `VITE_APP_API_QUICK_QUOTE_BASE_URL=/api/v1/` (set it in Netlify's environment), set `CORS_ORIGIN` to the Netlify origin, and `COOKIE_SAMESITE=lax`. The browser then talks only to the Netlify origin. Check which client IP this API receives behind the extra hop and adjust `TRUST_PROXY` so rate limits still see real visitors.
  2. **Subdomains of one domain** (`app.example.com` and `api.example.com`). Set `CORS_ORIGIN` to the app origin.
  Either way, verify the path real users take with `npm run smoke -- https://app.example.com/api/v1 --origin https://app.example.com`.
- "Continue as guest" creates a private throwaway workspace per visitor. Stale ones are deleted after 7 days.

## Workspaces, roles and permissions

Every record belongs to a workspace and every query is scoped to the caller's workspace. Roles come from the member's role in that workspace:

| Role | Can do |
|---|---|
| Owner, Admin | Everything in the workspace, including team, company settings and catalog |
| Estimator | Create and edit quotations, customers and sites; use AI descriptions |
| Accountant | Create invoices and record payments; customers and sites; AI descriptions |
| Viewer | Read-only |

Only the Owner can create or change Admins. Team members join by invitation link (single use, 7 days). The matrix lives in `src/utils/permissions.ts`; the frontend mirrors it in `src/lib/permissions.ts`, so **change both together**.

## Platform admin (managing the platform, not businesses)

A platform admin can list workspaces, see usage numbers and members, suspend or reactivate a workspace, and disable or re-enable an account, each with a written reason that is audit-logged. A suspended workspace is locked out immediately and its customer links stop working. Platform admins **cannot read any business data** (quotations, invoices, customers) and get no extra rights inside workspaces.

There is deliberately no API to become a platform admin. Run this on the server:

```bash
npm run platform-admin -- grant someone@example.com
npm run platform-admin -- list
npm run platform-admin -- revoke someone@example.com
```

## Quotations: totals, links and approval

- The server recalculates every line and document total; client-sent totals are ignored. GST is applied **per line or on the whole document, never both** (the API rejects both).
- Staff can create a private link for a quotation. Customers open it without an account and can accept or decline. Only a hash of the link token is stored, so a link can be copied only when it is created. Editing a quotation after sending invalidates its old links. Accepted or invoiced quotations cannot be edited.
- Revision history and a timeline of events are kept per quotation.

## Health checks

- `GET /api/v1/healthcheck`: liveness only (never touches dependencies).
- `GET /api/v1/healthcheck/ready`: checks the database (503 if down) and Redis (reports `degraded` but stays 200). Use this for load balancer readiness.

At startup the server retries the database connection a few times and exits with a clear message if it cannot connect.

## Rate limiting and Redis

Login (10 per 15 min, per IP and per email), registration, guest login, token refresh, AI and public share links are rate limited. With `REDIS_URL` set, limits are shared across instances. Without Redis, or if Redis goes down, limits fall back to per-process memory (they reset on restart and are not shared across instances). Redis being down never blocks logins.

## Tests and CI

- `npm run test:integration` boots the real app and uses whatever `DATABASE_URL` points to. It creates throwaway accounts named `qqtest-*@example.invalid` and deletes them afterwards, but **point it at a development or dedicated test database, never production**. The database must already be migrated and seeded.
- GitHub Actions (`.github/workflows/backend-ci.yml`) runs type check, unit tests and build, then the integration tests against a MySQL service container.
- The same applies to `npm run dev`: the local server writes to whatever `DATABASE_URL` points to. Use a separate development database rather than the one production uses, so testing never touches real customers' data.

## Smoke test after a deploy

`npm run smoke` checks a running API end to end. Run it right after every deploy:

```bash
npm run smoke -- https://api.example.com/api/v1 --origin https://app.example.com
```

The first argument is the API base URL (including `/api/v1`). `--origin` is optional: it is your frontend's origin, and it adds a CORS check and sends that origin on cookie requests, as a browser would. The command exits with a non-zero code if any check fails, so it can also run in a deploy pipeline.

What it checks (about 30 checks):

- **Health:** liveness, and readiness (database up; it reports whether Redis is `degraded`).
- **Cookies:** the refresh cookie is `HttpOnly` and scoped to `/api/v1/auth`; on HTTPS it is also `Secure` with `SameSite=None`. There is no access-token cookie, and the refresh token never appears in a response body.
- **Tokens:** the access token works only as a Bearer header, the refresh cookie issues a new token and is rotated, and replaying the old cookie is rejected.
- **Quotations:** a quotation is created with deliberately wrong totals, and the server must recalculate them (12.5 x 80 + 500 = 1500).
- **Customer link:** creating a share link, opening it without signing in, accepting it as a customer, refusing a second answer, and the quotation being locked from edits.
- **Guards:** workspace users cannot reach `/platform`, a request from an unknown origin cannot use the refresh cookie, and logout clears the cookie.

How it stays safe to run against production:

- It aborts before writing anything if the server has no `/healthcheck/ready`, which means an older version. Deploy the current code first.
- It never registers real accounts. All test data goes into a throwaway **guest workspace** (the "Continue as guest" demo), which the server deletes after 7 days.
- It needs the database to be migrated and seeded (`npm run migrate` and `npm run seed`), and it is rate limited like any client (guest sessions: 10 per hour per IP).

## Deployment checklist

1. Set `NODE_ENV=production`, strong distinct token secrets, and an exact `CORS_ORIGIN`.
2. Set `TRUST_PROXY` to match your host, and use HTTPS (the refresh cookie is `Secure`).
3. Run `npm run migrate` on each deploy.
4. Serve the frontend and API on the same site (see the authentication caveat).
5. Point your platform's health check at `/api/v1/healthcheck/ready`.
6. Tune the database pool in `DATABASE_URL` (for example `?connection_limit=10&pool_timeout=20`).
7. Create the first platform admin with `npm run platform-admin -- grant ...`.
8. Run `npm run smoke -- <api url> --origin <frontend origin>` and confirm every check passes.
