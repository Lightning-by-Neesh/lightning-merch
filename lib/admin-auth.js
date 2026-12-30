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
    return '__Secure-ltg_' + name + '=' + token + '; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=' + age;
  }));
}
export async function adminBody(req, res) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    res.status(415).json({ error: 'Send JSON.' });
    return false;
  }
  try {
    const limit = 16384;
    if (Number(req.headers['content-length']) > limit) {
      res.status(413).json({ error: 'Request is too large.' });
      return false;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > limit) {
        res.status(413).json({ error: 'Request is too large.' });
        return false;
      }
      chunks.push(Buffer.from(chunk));
    }
    const body = Buffer.concat(chunks).toString('utf8');
    req.body = body ? JSON.parse(body) : {};
    return true;
  } catch {
    res.status(400).json({ error: 'Invalid JSON.' });
    return false;
  }
}

export async function requireAdmin(req, res, { logout = false, parsed = false } = {}) {
  res.setHeader('Cache-Control', 'no-store');
  if (!sameOrigin(req)) {
    res.status(403).json({ error: 'Use the admin panel on this site.' });
    return null;
  }
  if (!parsed && ['POST', 'PATCH'].includes(req.method) && !await adminBody(req, res)) return null;
  const jar = cookies(req);
  let token = jar['__Secure-ltg_access'];
  const refresh = jar['__Secure-ltg_refresh'];
  if (logout) setSession(res, null);
  if (token || refresh) {
    const auth = authClient();
    let result = token ? await auth.auth.getUser(token) : { error: true };
    if (result.error && refresh) {
      const refreshed = await auth.auth.refreshSession({ refresh_token: refresh });
      if (!refreshed.error && refreshed.data.session) {
        token = refreshed.data.session.access_token;
        result = await auth.auth.getUser(token);
        if (!logout && !result.error && allowedEmail(result.data.user?.email)) setSession(res, refreshed.data.session);
      }
    }
    if (!result.error && result.data?.user && (logout || allowedEmail(result.data.user.email))) {
      return { ...result.data.user, token };
    }
  }
  if (logout) return {};
  setSession(res, null);
  res.status(401).json({ error: 'Sign in to continue.' });
  return null;
}
