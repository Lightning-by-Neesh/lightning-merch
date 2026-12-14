# Lightning

Bolt Space is a React and Vite site with a running timeline and a storefront for the Lightning tee and tank at `/#kits`. It uses a local catalog and saves the cart in the browser. On the client-review branch, checkout records an order in staging Supabase and uses PayHere Sandbox for payment testing. The public Lightning site has its own deployment.

## Develop and verify

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
npm run lint
npm test
npm run build
npm run preview
```

Product details, sizes, and prices live in `lib/catalog.js`. Product art and the club emblem are served from `public/`. The customer information pages live in `info/`.

## Vercel

Use the Vite preset. Vite builds the storefront and the four information pages to `dist/`. Vercel serves `api/orders.js` as `/api/orders`.

1. Run `supabase/schema.sql` once in the Supabase SQL Editor for a new checkout database, then apply the numbered files in `supabase/migrations/` in order.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel. Keep the service-role key server-only.
3. Set `VITE_WHATSAPP_NUMBER=94766672557` for the public store contact metadata. The storefront falls back to the same Lightning WhatsApp number. The admin retains the bank-transfer workflow for historical orders.
4. Review LKR prices in `lib/catalog.js` before each drop.

Use `vercel dev` with the Supabase environment configured to exercise checkout locally. The Vite preview serves the static build.

Space Pass reservations use the same Supabase environment and are saved by `/api/space-passes`. Apply `supabase/migrations/005_cgnat_rate_limit.sql` and `supabase/migrations/007_space_passes.sql` before enabling the route. Update the running calendar in `lib/spaces.js`; registration closes at each listed start time.

## PayHere staging

1. Create a dedicated staging Supabase project. Apply the base schema and migrations there, including `008_payhere.sql` and `009_payhere_readiness.sql`. Point the staging Vercel environment at that database. Leave the production deployment, domain, database, and variables as they are.
2. Create a PayHere Sandbox merchant account. Register the staging HTTPS domain in Integrations and obtain its sandbox Merchant ID and Merchant Secret. PayHere must be able to post directly to `/api/payhere-notify` on this domain. A preview behind Vercel sign-in cannot receive the callback without a staging-specific access setup.
3. Set `PAYHERE_MODE=sandbox`, `PAYHERE_SITE_URL` to the staging origin, and `PAYHERE_MERCHANT_ID` and `PAYHERE_MERCHANT_SECRET` as staging server variables. Redeploy staging. Use `PAYHERE_SITE_URL` as the storefront URL during the test, since checkout enforces that exact origin.
4. Place test orders using [PayHere’s sandbox cards](https://support.payhere.lk/sandbox-and-testing). Verify successful, declined, and cancelled payments, receipt reload, and a retry after a confirmed failure. Confirm that the order is marked paid in staging admin only after the signed callback. An attempt without a confirmed result stays pending so checkout cannot start a second charge.
5. Before merchant review, attach the final product photos or listings, confirm the published business details and policies, and supply an accessible staging review URL. This branch accepts sandbox credentials only.

The optional PostgreSQL concurrency test requires `psql`, a local Unix socket, and a fresh empty database named `payhere_test_*`. Set `PAYHERE_TEST_PG_SOCKET`, `PAYHERE_TEST_PG_DATABASE`, and, if needed, `PAYHERE_TEST_PG_PORT` before running `npm test`. The suite creates its fixtures in that disposable database.

## Admin and Sheets

The separate `/admin` entry point talks only to server-side `/api/admin/*` routes.
Apply `supabase/migrations/003_admin.sql` before enabling admin sign-in.
Set server-only `SUPABASE_ANON_KEY` and `ADMIN_ALLOWED_EMAILS`.
In Supabase Authentication → Users → Add user → Create new user, enter the allowed
email, choose a unique initial password, and enable email confirmation. Keep public
signups disabled. The account password must be entered privately by its owner.

For Sheets, enable the Google Sheets API for a Google Cloud service account.
Share the target spreadsheet with that service-account email as Editor.
Set `GOOGLE_SHEETS_CLIENT_EMAIL`, `GOOGLE_SHEETS_PRIVATE_KEY`,
`GOOGLE_SHEET_ID`, and optionally `GOOGLE_SHEET_TAB` (default `Orders`).
Missing credentials leave checkout working and make sync return `skipped: true`.
The tab is created automatically when configured. Automatic sync runs after
the order response with a four-second Google request budget. A shared database
lease serializes sheet writers. A busy lease or Google failure is logged by code
only. Use **Sync to Google Sheet** to catch up after failures.
