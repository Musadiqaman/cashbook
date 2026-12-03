# Cashbook backend — v3

Normal local MongoDB, MongoDB Atlas, and a separate Vercel backend project are supported. This folder has its own package.json and lockfile. There is no root workspace or Docker requirement.

## Local run — Windows / macOS / Linux

Use Node **22.22.2 or newer within 22.x**, or **24.15.0 or newer within 24.x**. Node 22.22.3 is supported.

Keep your normal MongoDB service running. Then open a terminal inside this `backend` folder:

```bash
npm install
npm run dev
```

The first `npm run dev` automatically creates `.env`, fills missing configuration values, and generates a secure application secret. Existing non-empty settings are preserved; a missing or invalid `APP_SECRET` is regenerated. The visible `env.example` template is used first, so Windows extraction does not depend on hidden dotfiles.

Default configuration:

```dotenv
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/cashbook
APP_ORIGIN=http://localhost:5173
```

The generated `APP_SECRET` is also in `.env`. Keep it private. Ordinary standalone MongoDB works; no replica-set setup is needed. The database and declared indexes are created automatically.

Start the frontend in a second terminal using its README. Open **http://localhost:5173**. The backend readiness endpoint is **http://localhost:4000/health/ready**.

If using an existing local database named `cashboo`, set `MONGODB_URI=mongodb://127.0.0.1:27017/cashboo` in `.env`. Existing account and entry records remain readable. Never point development tests at a real business database.

## Folder responsibilities

| Folder / file       | Purpose                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| `src/models/`       | Individual User, Session, Entry and RateLimit models; legacy audit reader |
| `src/routes/`       | Endpoint definitions, authentication and rate-limit middleware            |
| `src/controllers/`  | Request validation, service calls and HTTP responses                      |
| `src/services/`     | Authentication, entry operations, dashboard aggregation and PDF export    |
| `src/validators/`   | Strict input schemas and category/date rules                              |
| `src/middleware/`   | Session auth, CSRF, proxy validation, rate limits and error handling      |
| `src/config/`       | Environment, MongoDB and logging configuration                            |
| `src/utils/`        | Exact money conversion, dates, signing and errors                         |
| `src/app.js`        | Express middleware and route assembly                                     |
| `src/server.js`     | Local/persistent Node server and graceful shutdown                        |
| `src/serverless.js` | Reusable MongoDB initialization for Vercel                                |
| `api/index.js`      | Vercel function entry point                                               |
| `scripts/setup.mjs` | Automatic local `.env` setup                                              |
| `test/`             | Real MongoDB API tests, money tests and function adapter checks           |

## Deploy

Follow **README-VERCEL.md**. Import this folder as a separate Vercel project, with Root Directory `backend` when both folders share one repository. The frontend is imported as a second project.

## Commands

```bash
npm test
npm run test:replica
npm run db:indexes
npm run secret
```

`npm test` starts a genuine temporary standalone MongoDB. `test:replica` repeats the API tests on a temporary replica set. The first test run downloads the MongoDB binary. These tests never use your `.env` database. The optional cross-project test requires the sibling `frontend` folder.

`npm start` is for a persistent Node server after its environment is configured; Vercel invokes `api/index.js` automatically.

## Common local errors

| Message                                   | Fix                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Connection refused / cannot reach MongoDB | Start the installed MongoDB service; confirm Compass can connect to `mongodb://127.0.0.1:27017` |
| `EADDRINUSE`                              | Stop the older backend terminal with Ctrl+C before starting this version                        |
| `Invalid environment fields: APP_SECRET`  | Run `npm run setup`, then start with `npm run dev`; setup now repairs a missing/placeholder secret |
| `ENOENT: backend\.env.example`           | Use this updated ZIP and run `npm run setup`; it reads the visible `env.example` file first       |
| Origin rejected                           | Open the frontend at `http://localhost:5173` and use that exact `APP_ORIGIN`                    |
| Replica set required                      | You are running the previous package. Use this new backend folder                               |
| Port 5173 already in use                  | Stop the earlier frontend terminal, then start this one                                         |

Architecture, safeguards, limits and verification are in `docs/`.

## Family workspace (v3)

- The first account on a fresh database is the **Super Admin**. Public registration closes after that account exists.
- The Super Admin creates the other Admin accounts from **Settings → Team access**. Existing legacy accounts can be linked by email if they are not already assigned to a workspace.
- All Admins can view shared entries, dashboard totals, member summaries and Activity Logs. Admins can edit or delete their own entries; the Super Admin can edit or delete any member's entry.
- Cash entries require only `type`, `amount` and `title` (description). The server assigns the entry date using the signed-in user's timezone.
- Deletion removes the entry from the ledger. The actor, target member, description and amount remain in Activity Logs.
- New sessions expire after **365 days**. Signing out, signing out everywhere, or changing the password still revokes sessions.

For an existing v2 database, the first legacy account that signs in is promoted to Super Admin and becomes the family workspace owner. The Super Admin can then link the other existing accounts from Settings. Existing entries remain attached to their original accounts and become visible when those accounts are linked. Active v2 browser sessions are upgraded to a 365-day cookie on their first request after deployment. Sessions already expired require a new sign-in.


## Family ledger updates

The current family ledger supports brother-wise attribution for each cash entry, up to four compressed receipt images (600 KB each), expense categories, a restricted cashier role, coloured PDF transaction exports, and an optional server-enforced daily entry window. Existing transactions without a `memberId` remain attributed to the account that originally recorded them.

After deploying the updated backend, run the normal database index setup (`npm run db:indexes`) once so the new workspace-settings and member-ledger indexes are created. No new third-party runtime package is required for PDF generation.

## Upgrade existing family members to Brother records

For an existing installation upgrading to the separate Brother ledger model, run the following commands from the backend directory after setting the production environment variables:

```bash
npm run db:migrate-brothers
npm run db:indexes
```

This creates persistent Brother records from existing non-Cashier workspace accounts and updates their historical transaction assignments. The migration is idempotent; do not drop or reset the database.

The Super Admin manages login accounts (Admin and Cashier). Super Admin and Admin can add Brother records separately. Cashier accounts can only create cash entries and view their own activity logs.
