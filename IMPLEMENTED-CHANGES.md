# Family Cashbook revision

## Dashboard
- Restored the existing Cash Flow graph and Brother Summary graph/panel.
- Kept only Balance, Cash In, and Cash Out summary cards. Net Cash Flow and entry-count summary are removed.
- Removed the Recent Transactions panel from Overview only.
- Added Today (default), Yesterday, This Month, Last Month, and Custom date filters.
- Added a Brother filter for dashboard totals and summary.

## Brothers and transactions
- Brothers are now independent database records, not login accounts.
- Admin and Super Admin can add a brother once. The saved brother list is reused in Cash In and Cash Out forms, dashboard, transactions, activity, and PDF filters.
- Every new entry requires a saved brother selection.
- Added the `Shop expenses` Cash Out category and category filtering in Transactions and PDF export.
- Up to four compressed receipt images remain supported per entry.

## Roles
- One Super Admin is enforced by the existing unique partial index.
- Super Admin can create multiple Admin and Cashier login accounts.
- Admin can add brothers and review, edit, and delete all family entries.
- Cashier can only create Cash In / Cash Out entries, select a brother, and view their own Activity Logs. Cashier cannot access reports, dashboard, settings, profile or password-change endpoints.

## Reports and time restrictions
- Transactions export is PDF, with the existing green/neutral report styling, Brother name, category, and totals.
- Brother and category filters are included in PDF export.
- Existing server-side daily entry time restriction is retained.

## Existing database migration
Before using the new Brother selector with existing records, run this once from `cashflow/backend` against the configured production database:

```bash
npm run db:migrate-brothers
```

The migration creates a Brother record for each existing non-Cashier workspace account and reassigns the old entries to those Brother records. It is idempotent and can be safely rerun. Then run:

```bash
npm run db:indexes
```

Do not reset or drop the database.


### Overview header correction
- The top utility/breadcrumb bar is restored on the Overview route.
- The Overview title/subtitle and Cash In/Cash Out quick-action buttons are restored.
- Preserved the dashboard filters, Balance/Cash In/Cash Out cards, cash-flow graph, and brother summary.
- Kept the top utility bar on all other pages.


### Visual and password update
- Restored the Overview utility header while keeping the clean dashboard content.
- Reduced the Balance, Cash In and Cash Out cards and tightened dashboard spacing.
- Applied a DigiKhata-inspired orange-red, warm beige and deep-ink palette across the interface, with green retained for positive Cash In values.
- Added consistent custom styling for select controls and option lists, including light and dark themes.
- Reduced the minimum password length from 12 to 6 characters for initial registration, new Admin/Cashier accounts, and password changes. Existing passwords remain valid.

### Favicon and dark-mode refinement
- Replaced the legacy green browser favicon and all installed-app PNG icons with the orange-red and warm-cream Cashbook mark.
- Updated the browser theme colour and PWA manifest colours, and versioned icon URLs to avoid stale cached green icons.
- Reworked dark mode around charcoal surfaces, readable neutral text, orange-red brand accents, and a clear green positive-value colour for Cash In.
- Updated the cash-flow chart to use theme-aware colours and corrected the theme previews, dropdowns, entry tips, avatars and sign-in illustration for dark mode.


### Camera image capture
- Added a dedicated Take photo action to Cash In and Cash Out forms alongside image upload.
- Uses the browser camera with the rear-facing camera preferred on supported phones and a live preview/capture flow.
- Provides a native device-camera fallback (`capture=environment`) when live camera access is unavailable or denied.
- Retains the four-image limit, image preview/removal, and existing image compression before saving.
- Camera access requires HTTPS (or localhost) and user permission in supported browsers.
