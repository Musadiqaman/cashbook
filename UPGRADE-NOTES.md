# Cashbook v3.1 - Family Ledger Updates

## Included changes

- Simplified Overview: Balance, Cash In and Cash Out only. Net cash flow, entry count and Recent Transactions are removed. The Cash Flow graph and Brother Summary remain on Overview.
- Overview date filter defaults to Today and includes Yesterday, This Month, Last Month and Custom dates.
- Every new entry can be assigned to a brother/member. Transactions and PDF exports can be filtered to one brother or the combined family ledger.
- Cash In and Cash Out support up to four compressed receipt images per entry.
- Cash Out includes an expense category selector.
- New Cashier role: can record Cash In/Cash Out for a selected brother and see only their own Activity Logs. Cashiers cannot browse transactions or Overview, open Settings, export reports, edit/delete entries, or change their password/profile.
- Transaction export is now a formatted, coloured PDF report. The report includes family/brother selection, date/type filters, totals, categories and attachment counts.
- Settings includes an optional daily entry-hours restriction, enforced by the backend. For example, lock entries from 20:00 until 08:00.
- Existing Admin and Super Admin permissions remain in place. Admins can manage entries they recorded or entries assigned to their own ledger; Super Admin can manage all entries.

## Deploying to existing Vercel projects

1. Update and deploy the backend project using the `backend` folder.
2. Update and deploy the frontend project using the `frontend` folder.
3. Keep the existing environment variables and values. No new environment variables or third-party runtime packages are required.
4. On an existing database, existing entries without a `memberId` remain attributed to the account that originally recorded them. No manual data rewrite is required.
5. Run `npm run db:indexes` once from the backend folder after deployment so the new member-ledger and workspace-settings indexes are created.
6. Open Settings. Add brother accounts as before, or select Cashier when creating/linking a restricted cashier login.
7. Set the daily entry-hours restriction in Settings if required. It is off by default; switch it on and save the lock/allow times.
8. All family ledger accounts must continue to use the same currency.

## Permissions

| Action | Admin | Super Admin | Cashier |
|---|---:|---:|---:|
| Record Cash In / Cash Out | Yes | Yes | Yes |
| Assign an entry to a brother | Yes | Yes | Yes |
| View all family transactions | Yes | Yes | No |
| View Overview and balances | Yes | Yes | No |
| View Activity Logs | Yes | Yes | Own logs only |
| Edit/delete own or assigned entries | Yes | Yes | No |
| Edit/delete any family entry | No | Yes | No |
| Export PDF reports | Yes | Yes | No |
| Configure daily entry hours | Yes | Yes | No |
| Create/link brother or cashier accounts | No | Yes | No |
| Change password/profile | Yes | Yes | No |

## Image upload limits

Images are resized and compressed in the browser, with a maximum of four images per entry and 600 KB per compressed image. The backend and frontend gateway allow a request body large enough for the four-image limit while keeping uploads below the hosting request-size ceiling.


## Latest visual and password refinement

- The Overview utility header, Overview title/subtitle and Cash In/Cash Out quick-action buttons are restored.
- Overview statistic cards are smaller and dashboard spacing is tighter.
- The interface uses a DigiKhata-inspired orange-red, warm beige and deep-ink palette.
- Select and option controls have consistent styling in light and dark themes.
- Password minimum is now 6 characters for registration, account creation and password changes. Existing passwords continue to work.
