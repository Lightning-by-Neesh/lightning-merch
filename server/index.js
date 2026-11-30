import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { migrate, openDatabase } from './db.js';
import { authRoutes, bootstrapStaff } from './auth.js';
import { catalogRoutes } from './catalog.js';
import { orderRoutes } from './orders.js';

const path = relative => fileURLToPath(new URL('../' + relative, import.meta.url));
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3001);
const renderOrigin = process.env.RENDER === 'true' ? process.env.RENDER_EXTERNAL_URL : undefined;
const origin = new URL(process.env.APP_ORIGIN || renderOrigin || `http://localhost:${port}`);
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to connect to PostgreSQL.');
if (production && origin.protocol !== 'https:') throw new Error('Set APP_ORIGIN to the public HTTPS origin.');
if (!existsSync(path('dist/index.html'))) throw new Error('Run npm run build before starting the app.');
const pool = openDatabase(process.env.DATABASE_URL);
await migrate(pool);
await bootstrapStaff(pool, process.env.LIGHTNING_BOOTSTRAP_EMAIL, process.env.LIGHTNING_BOOTSTRAP_PASSWORD);

const app = express();
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 0));
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'img-src': ["'self'", 'data:', 'https:'],
      'upgrade-insecure-requests': production ? [] : null
    }
  },
  strictTransportSecurity: production,
  referrerPolicy: { policy: 'no-referrer' }
}));
app.use('/api', (request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
  const allowed = request.get('Origin') === origin.origin;
  if (!allowed) return response.status(403).json({ error: 'Request origin is not allowed.' });
  if (request.method !== 'DELETE' && !request.is('application/json')) {
    return response.status(415).json({ error: 'Send JSON.' });
  }
  next();
}, express.json({ limit: '32kb' }));
app.get('/api/health', async (_request, response) => {
  await pool.query('SELECT 1');
  response.json({ ready: true });
});
authRoutes(app, pool, production);
catalogRoutes(app, pool);
orderRoutes(app, pool);
app.use('/api', (_request, response) => response.status(404).json({ error: 'Not found.' }));
app.use('/assets', express.static(path('assets')));
app.use('/products', express.static(path('products')));
app.use('/info', express.static(path('info')));
app.get('/bolt.css', (_request, response) => response.sendFile('bolt.css', { root: path('.') }));
app.get(['/run-club', '/run-club.html', '/run-club/'], (_request, response) => response.redirect(301, '/'));
app.use(express.static(path('dist'), { index: false }));
app.get('/', (_request, response) => response.sendFile('index.html', { root: path('dist') }));
app.get('/admin', (_request, response) => {
  response.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' }).sendFile('index.html', { root: path('dist') });
});
app.use((error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error.code === '23505') return response.status(409).json({ error: 'That product URL is already in use.' });
  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).json({ error: error.type ? 'Invalid JSON request.' : error.message });
  }
  console.error('Request failed', error.code || error.name);
  response.status(500).json({ error: 'Something went wrong. Try again.' });
});
const server = app.listen(port, () => console.log(`Lightning listening on ${port}`));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => pool.end()));
}
