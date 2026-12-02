import { createClient } from '@supabase/supabase-js';

export const serviceClient = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
export const authClient = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
export const allowedEmail = email => typeof email === 'string' && (process.env.ADMIN_ALLOWED_EMAILS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

export function sameOrigin(req) {
  if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) return true;
  const origin = req.headers.origin;
  return req.headers['sec-fetch-site'] !== 'cross-site' && origin === 'https://' + req.headers.host;
}
export function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(value => {
    const at = value.indexOf('=');
    return at < 0 ? ['', ''] : [value.slice(0, at).trim(), value.slice(at + 1)];
  }));
}
export function setSession(res, session) {
  res.setHeader('Set-Cookie', ['access', 'refresh'].map(name => {
    const token = session?.[name + '_token'] || '';
    const age = session ? (name === 'access' ? 3600 : 604800) : 0;
    return 'ltg_' + name + '=' + token + '; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=' + age;
  }));
}
export async function requireAdmin(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const jar = cookies(req);
  if (!jar.ltg_access && !jar.ltg_refresh) { res.status(401).json({ error: 'Sign in to continue.' }); return null; }
  const auth = authClient();
  let result = jar.ltg_access ? await auth.auth.getUser(jar.ltg_access) : { data: {}, error: true };
  if (result.error && jar.ltg_refresh) {
    const refreshed = await auth.auth.refreshSession({ refresh_token: jar.ltg_refresh });
    if (!refreshed.error && refreshed.data.session) {
      result = await auth.auth.getUser(refreshed.data.session.access_token);
      if (!result.error && allowedEmail(result.data.user?.email)) setSession(res, refreshed.data.session);
    }
  }
  const user = result.data?.user;
  if (result.error || !user || !allowedEmail(user.email)) {
    res.status(401).json({ error: 'Sign in to continue.' });
    return null;
  }
  if (!sameOrigin(req)) {
    res.status(403).json({ error: 'Use the admin panel on this site.' });
    return null;
  }
  return user;
}
