# Verification plan — Cashbook v3

The v3 release changes the data visibility model, role permissions, entry fields, deletion behavior, Activity Logs and session expiry. Run the checks below against a temporary standalone MongoDB before deployment.

## Automated checks

In `backend`:

```bash
npm ci
npm test
npm run test:replica
```

In `frontend`:

```bash
npm ci
npm test
npm run build
```

The backend test suite uses a temporary database and must not point at production data. The proxy tests must confirm that DELETE requests are forwarded with cookies and CSRF headers.

## Manual family workspace checks

1. On a fresh database, create the first account. Confirm it is Super Admin and public registration is closed.
2. Create two Admin accounts from Settings. Confirm Admin accounts cannot create further accounts.
3. Sign in as each Admin. Confirm all members' entries and member totals are visible in Overview, Cash in, Cash out and Transactions.
4. Select each member and verify the entries and totals change to that member.
5. Create a cash entry. Confirm the form contains only Amount and Description and the server assigns the date.
6. Confirm an Admin can edit/delete their own entry but cannot edit/delete another Admin's entry. Confirm the Super Admin can manage any entry.
7. Delete an entry. Confirm it disappears from the ledger and a matching `entry_deleted` record remains in Activity Logs.
8. Create/link an Admin and confirm the account action is logged.
9. Confirm a new session's server expiry and browser cookie are 365 days. Confirm password change and sign-out still revoke sessions.
10. For an existing v2 database, sign in with the original account, confirm it becomes Super Admin, then link the other legacy accounts by email. Confirm their old entries become visible.

## Deployment checks

No account-specific Vercel deployment or live Atlas verification is performed by local tests. Deploy both Vercel projects together, verify `/health/ready`, then test registration/login, all three accounts, shared views, delete/activity logging and reload persistence on the production domain.
