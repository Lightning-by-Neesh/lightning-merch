import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '../bolt.css';

const Admin = lazy(() => import('./Admin.jsx'));
const Store = lazy(() => import('./Store.jsx'));
const isAdmin = /^\/admin\/?$/.test(location.pathname);
if (isAdmin) document.title = 'Lightning admin';
else document.body.className = 'shop-page';

createRoot(document.getElementById('root')).render(
  <Suspense fallback={<p role="status" className={isAdmin ? undefined : 'board-status'}>Loading…</p>}>
    {isAdmin ? <Admin /> : <Store />}
  </Suspense>
);
