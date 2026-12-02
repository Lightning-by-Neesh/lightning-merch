import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { allowedEmail, adminBody, authClient, requireAdmin, sameOrigin, serviceClient, setSession } from '../../lib/admin-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Use the admin panel on this site.' });
      if (!await adminBody(req, res)) return;
      const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      if (!isIP(ip)) return res.status(400).json({ error: 'Invalid connection.' });
      const hash = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY).update(ip).digest('hex');
      const { data: permitted, error } = await serviceClient().rpc('check_admin_login_limit', { p_ip_hash: hash });
      if (error) throw error;
      if (!permitted) { res.setHeader('Retry-After', '900'); return res.status(429).json({ error: 'Please wait 15 minutes before trying again.' }); }
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || !password || password.length > 256 || !allowedEmail(email.trim())) {
        return res.status(401).json({ error: 'Email or password is incorrect.' });
      }
      const { data, error: loginError } = await authClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (loginError || !data.session || !allowedEmail(data.user?.email)) return res.status(401).json({ error: 'Email or password is incorrect.' });
      setSession(res, data.session);
      return res.status(200).json({ authenticated: true, email: data.user.email });
    }
    const user = await requireAdmin(req, res, { logout: req.method === 'DELETE' });
    if (!user) return;
    if (req.method === 'GET') return res.status(200).json({ authenticated: true, email: user.email });
    if (req.method === 'DELETE') {
      if (user.token) {
        const { error } = await serviceClient().auth.admin.signOut(user.token, 'local');
        if (error) return res.status(503).json({ authenticated: false, error: 'Session revocation could not be confirmed.' });
      }
      return res.status(200).json({ authenticated: false });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Unsupported method.' });
  } catch {
    return res.status(503).json({ error: 'Admin authentication is temporarily unavailable.' });
  }
}

export const config = { api: { bodyParser: false } };
