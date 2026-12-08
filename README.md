This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Supabase account setup

1. Create your account in Supabase Authentication with email and password.
2. In the Supabase SQL Editor, run the files in `supabase/` in number order:
   - `00_create_transactions.sql` creates the `transactions` table.
   - `01_transactions_rls.sql` limits each account to its own transactions. If you are moving over existing rows, also run the commented backfill query at the bottom, with your account email filled in.
   - `02_allowance.sql` adds the daily allowance and pause/resume.
   - `03_spending_day.sql` makes days run from 4am to 4am.
   - `04_quick_add_and_money.sql` stores money as exact pence and adds quick-add buttons.

   When a new numbered file is added later, run just that one. Running all of them again, in order, is also safe and changes nothing. Don't re-run an older file on its own, because later files replace some of the functions it creates.
3. Set `TRACKR_OWNER_ID` (your Auth user UUID, from Supabase Authentication → Users) and `CRON_SECRET` in `.env.local` and in Vercel.

The dashboard requires a signed-in account and talks to Supabase directly from the browser. Row-level security limits transaction access to that account.

### Daily allowance

The `ensure_allowance` database function adds £40 (`allowance_settings.daily_amount`) to the balance for every spending day (see below) that doesn't have one yet, up to today. It runs whenever the dashboard loads, and the Vercel cron (`/api/cron/allowance`, 04:05 UTC) calls it as a backup. A unique index allows only one allowance per day, so repeated runs never double-add, and a missed day is caught up on the next run.

The **Pause daily allowance** button on the dashboard stops new days being added. **Resume** starts again from today; paused days are never back-filled.

### Spending days

A day runs from 04:00 to 04:00 UK time (`allowance_settings.day_start_hour`), so anything logged just after midnight counts towards the evening before, and the next day's allowance arrives at 04:00. Each transaction stores its day in `spent_on`; the form's Day field defaults to the current spending day and can be changed to back-date an entry. "Left to Spend Today" is today's allowance + today's top-ups − today's expenses.

### Quick add, editing and undo

Tick **Save as a quick button** when logging a transaction to add it to the Quick Add row; one tap on a button logs it for the current spending day. **Edit** on the Quick Add row lets you reorder or remove buttons. Transactions (except allowances) can be edited or deleted from Recent Activity. Logging, editing and deleting all show a message with **Undo** for a few seconds.

Amounts are stored as `numeric(12,2)` and all totals are calculated in whole pence, so there are no floating-point rounding errors.
