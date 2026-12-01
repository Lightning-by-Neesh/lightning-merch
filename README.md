# Lightning

Bolt Space is a React and Vite storefront for the Lightning tee and tank. It uses a local catalog and saves the cart in the browser. Prices are placeholders and checkout is disabled.

## Develop and verify

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
npm run lint
npm run build
npm run preview
```

Product details, sizes, and preview prices live in `lib/catalog.js`. Product art and the club emblem are served from `public/`. The customer information pages live in `info/`.

## Vercel

Use the Vite preset. Vite builds the storefront and the four information pages to `dist/`. The project requires no environment variables.
