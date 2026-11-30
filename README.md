# Lightning

The Lightning storefront and staff admin are React applications built with Vite. Express serves both from one origin. PostgreSQL stores the catalog, prices, inventory, staff sessions and manual orders. The app seeds the existing Tee and Tank with their original links and artwork. Prices and stock start unset.

## Run locally

Use Node 24 and a PostgreSQL database. Copy `.env.example` to `.env` and set `DATABASE_URL`. The app applies its migrations on startup.

```sh
npm ci
npm run build
npm run admin:create
npm start
```

For the account creation command, provide `LIGHTNING_ADMIN_EMAIL` and `LIGHTNING_ADMIN_PASSWORD` through your terminal environment or secret manager. Use a unique password of at least 16 characters. Provision one account per staff member. The app uses expiring server-side sessions.

The storefront is at `http://localhost:3001/`. Staff sign in at `http://localhost:3001/admin`. In another terminal, use `npx vite build --watch` to rebuild the frontend as you edit. `npm run dev` restarts the server on backend changes.

## Store operations

- **Products** lets staff add items, edit descriptions and image URLs, show or hide products, and manage XS–XL availability, prices and inventory. Storefront links stay stable after creation.
- **Discounts** are set with a sale price for each size. The storefront shows regular and sale prices. Clearing the sale price ends the discount. Order lines keep the effective price at the time the order was recorded.
- **Orders** records direct sales with customer and fulfilment details. Recording an order reserves stock. Staff can mark orders packed or dispatched, or cancel and return inventory before dispatch.
- Storefront carts stay in the browser. Online payments, discount codes, refunds, shipping integrations and automated email are outside this workflow.

## Deploy

The Render Blueprint in `render.yaml` provisions a Free web service and a private Free PostgreSQL database in Singapore. The app uses Render's HTTPS URL unless `APP_ORIGIN` is set. The Free database expires after 30 days and has no backups. Use this environment for evaluation data.

On a fresh database, the app initializes one admin account from `LIGHTNING_BOOTSTRAP_EMAIL` and `LIGHTNING_BOOTSTRAP_PASSWORD`. Render generates the password in the web service's **Environment** section. Retrieve it privately from the dashboard. Restarts never reset the account. Confirm `/api/health`, the storefront and sign-in at `/admin`.

Run `npm ci && npm run build` and start with `npm start` on a Node host. Set `NODE_ENV=production`, `APP_ORIGIN` to the HTTPS public origin and `DATABASE_URL` to the managed PostgreSQL connection string. Use a database configured for backups and encrypted connections. Set `TRUST_PROXY_HOPS` to the verified number of trusted hops if the Node host sits behind a managed reverse proxy. Keep API and staff pages on the storefront origin. `GET /api/health` checks both server and database.

The GitHub Pages preview uses its own publication branch. Deploy this application to a Node host to activate the database-backed storefront and staff area.

Before handoff, provision staff accounts, set the actual prices and stock, confirm delivery and privacy details with the client, and test a manual order. A production gateway and verified payment callbacks are needed to activate online checkout. The site uses JA Jayagiri Sans when installed locally. A licensed webfont file is needed to serve it to all visitors.

## Verification

`npm run lint` checks source files. `npm run build` generates both React bundles. Run `TEST_DATABASE_URL=postgresql://… npm test` against a **disposable** PostgreSQL database to check staff authentication, discounts, concurrent stock reservation, duplicate order retries, stale inventory edits and cancellation. Build first.
