# Architecture and data integrity — Cashbook v3

The frontend and backend are independent npm packages. Routes connect middleware to controllers; controllers validate HTTP input and call services; services own persistence and queries. MongoDB is the source of truth.

## Family workspace and roles

A deployment has one family workspace (`workspaceId: family`). The first registered account is the Super Admin. Public registration closes once that account exists. The Super Admin can create new Admin accounts or link unassigned legacy accounts by email. Every member retains their own `userId` on each entry; workspace membership is used to scope shared reads. Admins can view all workspace entries and reports, but can edit/delete only their own entries. The Super Admin can manage every member's entries.

For an existing v2 database, the first legacy account to authenticate is promoted to Super Admin when no Super Admin exists. The other existing accounts remain unassigned until linked by the Super Admin. Existing entries remain attached to their original users and become visible when those users are linked.

## Ledger writes and reporting

New cash entries accept only type, amount and description. The backend assigns the entry date from the signed-in user's timezone. Amounts are integer minor units. Aggregation uses MongoDB Decimal128 sums and validates the result before converting to JSON numbers. Balances and member summaries are derived from ledger entries; there are no separately updated balance/rollup documents.

A unique `(userId, idempotencyKey)` index handles duplicate creation; payload hashing rejects key reuse for different data. A versioned comparison prevents lost edits. Each entry embeds its edit history. Hard deletion removes the entry document and writes a separate shared ActivityLog record containing actor, target member, description, type and amount. Activity Logs therefore retain evidence of deletes without leaving deleted entries in the active ledger.

The dashboard aggregates workspace members and supports a member filter and bounded date range. Transaction lists, history and PDF export are also scoped to workspace membership. All reads and mutations validate membership server-side.

## Authentication

Passwords use salted scrypt. Sessions store hashed random tokens and a copy of the user's `authVersion`. New sessions expire after 365 days. Password changes and explicit sign-outs revoke sessions through version checks. Active v2 seven-day sessions are upgraded once on their first authenticated request, including the browser cookie. Sessions already expired require a new sign-in.

## Deployment and PWA

PWA caching contains only public application assets. API responses, credentials and financial records are never cached; offline financial submissions are disabled. The frontend Vercel gateway keeps the browser on one cookie origin while the backend is a separate deployment. A server-only HMAC secret authenticates proxy request identity. The gateway forwards GET, POST, PATCH and DELETE requests. No MongoDB URI or secret is included in the React bundle.
