# Lightning

Bolt Space is a React and Vite storefront for the Lightning tee and tank. It uses a local catalog and saves the cart in the browser. Checkout records an order in Supabase and gives the buyer bank transfer details and a WhatsApp handoff.

## Develop and verify

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
npm run lint
npm run build
npm run preview
```

Product details, sizes, and prices live in `lib/catalog.js`. Product art and the club emblem are served from `public/`. The customer information pages live in `info/`.

## Vercel

Use the Vite preset. Vite builds the storefront and the four information pages to `dist/`. Vercel serves `api/orders.js` as `/api/orders`.

1. Run `supabase/schema.sql` once in the Supabase SQL Editor for a new checkout database, then apply `supabase/migrations/002_rate_limits.sql` for atomic checkout rate limits.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel. Keep the service-role key server-only.
3. Set the public bank details from `.env.example` and set `VITE_WHATSAPP_NUMBER=94766672557` for production. The default WhatsApp number is for testing.
4. Review LKR prices in `lib/catalog.js` before each drop.

Use `vercel dev` with the Supabase environment configured to exercise checkout locally. The Vite preview serves the static build.
