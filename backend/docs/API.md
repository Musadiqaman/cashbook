# API contract — Cashbook v3

Base path: `/api`. The browser uses same-origin HttpOnly cookies. Mutations require the configured `APP_ORIGIN`, JSON content type and a session-bound `X-CSRF-Token`. The browser keeps the CSRF token in memory, not localStorage.

## Authentication and team

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/auth/setup-status` | Reports whether the first Super Admin can be registered |
| POST | `/auth/register` | Initial account only; becomes the single Super Admin |
| POST | `/auth/login` | Sign in and issue a 365-day session |
| GET | `/auth/me` | Current public profile and CSRF token |
| POST | `/auth/logout` | End current session |
| POST | `/auth/logout-all` | Revoke all sessions for the current user |
| PATCH | `/auth/profile` | Update name and timezone; unavailable to Cashier |
| POST | `/auth/password` | Change password; unavailable to Cashier |
| GET | `/team/members` | List saved Brother records for the family workspace |
| POST | `/team/members` | Add a Brother record; Admin or Super Admin |
| GET | `/team/accounts` | List login accounts; Super Admin only |
| POST | `/team/accounts` | Create an Admin or Cashier login; Super Admin only |
| GET | `/team/activity` | Activity Logs; optional `memberId` filters by Brother, Cashier sees own logs only |
| GET/PATCH | `/team/settings` | Read/update the daily entry time restriction; Admin or Super Admin |

Brothers are independent database records and do not need login credentials. Admin and Super Admin accounts are separate from the Brother list.

## Ledger and reports

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` | Balance, cash totals, daily graph series and Brother summary; optional `memberId` |
| GET | `/entries` | Shared cursor-paginated entries; supports `memberId`, `type`, `category`, `from`, `to`, `reference`, `limit`, `cursor` |
| POST | `/entries` | Create entry with `Idempotency-Key: UUID`; requires a Brother `memberId` |
| PATCH | `/entries/:id` | Admin or Super Admin can review/edit any workspace entry |
| DELETE | `/entries/:id` | Admin or Super Admin can delete any workspace entry |
| GET | `/entries/:id/history` | Current entry and up to 50 legacy embedded/collection audit events |
| GET | `/entries/:id/images` | Retrieve up to four entry attachments; Admin or Super Admin |
| GET | `/export` | Coloured PDF report for the selected Brother or complete family ledger |

## Cash entry request

```json
{
  "type": "out",
  "amount": "1250.50",
  "title": "Shop stock purchase",
  "memberId": "<saved-brother-id>",
  "category": "Shop expenses",
  "images": []
}
```

Every entry must be attributed to a saved Brother. Cash In and Cash Out support up to four compressed receipt images. The backend sets the date using the signed-in user's timezone. Money is stored as integer minor units. The API never accepts `userId`, workspace, balance or currency from the browser.

Cash Out categories include `Shop expenses`, which can be filtered separately in Transactions and PDF reports.

## Roles and data visibility

- The first account is the only Super Admin. Public registration closes after it exists.
- Super Admin can create multiple Admin and Cashier login accounts.
- Super Admin and Admin can add persistent Brother records.
- Admin and Super Admin can review, edit and delete all family entries, view dashboard totals, filter Brother ledgers and export PDFs.
- Cashier can create Cash In and Cash Out entries after selecting a Brother, and can view only their own Activity Logs.
- Cashier cannot browse transactions, dashboard totals, reports, attachments, settings, account/profile settings or password-change endpoints.
- The Super Admin remains a single login role; multiple Admin accounts are supported.

## Errors and retries

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the highlighted fields.",
    "fields": { "title": "Add a short description." },
    "requestId": "request-uuid"
  }
}
```

- 400: invalid input, date or signed cursor.
- 401: missing/expired credentials or invalid login.
- 403: untrusted Origin, missing/invalid CSRF token, forbidden role or account not linked to workspace.
- 404: unavailable entry or Brother outside the workspace.
- 409: stale entry version, duplicate account/Brother, currency mismatch or idempotency conflict.
- 413: oversized JSON body. 415: non-JSON mutation.
- 422: export/report limit. 429: rate limit; honor `Retry-After`.

A successful new create returns 201. Replaying the same key and normalized request returns 200 with `replayed: true`, without another entry. Keep the same idempotency key after an uncertain network failure.

Health routes are outside `/api`: `GET /health/live`, `GET /health/ready`. In the two-project Vercel deployment, use the frontend origin; the server-only gateway signs requests to the backend.

## Existing database upgrade

Run `npm run db:migrate-brothers` once from the backend directory against the configured database. This creates Brother records for existing non-Cashier workspace accounts and reassigns historical entries. Then run `npm run db:indexes`. The migration is idempotent; do not drop or reset the database.
