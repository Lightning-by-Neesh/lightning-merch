import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { transaction } from './db.js';

const derive = promisify(scrypt);
const cookieName = 'lightning_session';
const duration = 8 * 60 * 60 * 1000;
const digest = value => createHash('sha256').update(value).digest('hex');

export async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

export function staffCredentials(rawEmail, password) {
  const email = rawEmail?.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password || password.length < 16 || password.length > 256) {
    throw new Error('Staff credentials require an email and a password of 16–256 characters.');
  }
  return { email, password };
}

export async function bootstrapStaff(pool, rawEmail, rawPassword) {
  if (!rawEmail && !rawPassword) return;
  const { email, password } = staffCredentials(rawEmail, rawPassword);
  await transaction(pool, async db => {
    await db.query('LOCK TABLE staff IN SHARE ROW EXCLUSIVE MODE');
    const { rowCount } = await db.query('SELECT id FROM staff LIMIT 1');
    if (!rowCount) {
      await db.query('INSERT INTO staff (email, password_hash) VALUES ($1, $2)', [email, await passwordHash(password)]);
    }
  });
}

export function authRoutes(app, pool, secure) {
  const cookie = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  function tokenHash(request) {
    const value = /(?:^|;\s*)lightning_session=([0-9a-f]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
    return value ? digest(value) : null;
  }

  app.post('/api/session', async (request, response) => {
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : '';
    const password = request.body?.password;
    if (email.length > 254 || typeof password !== 'string' || password.length > 256) {
      return response.status(400).json({ error: 'Enter a valid email and password.' });
    }
    const address = digest(request.ip);
    await pool.query('DELETE FROM login_limits WHERE resets <= now()');
    const { rows: [limit] } = await pool.query(`
      INSERT INTO login_limits VALUES ($1, 1, now() + interval '15 minutes')
      ON CONFLICT (address) DO UPDATE SET attempts = login_limits.attempts + 1
      RETURNING attempts
    `, [address]);
    if (limit.attempts > 12) return response.status(429).json({ error: 'Try again in 15 minutes.' });
    const { rows: [staff] } = await pool.query('SELECT * FROM staff WHERE email = $1', [email]);
    const [salt, hash] = (staff?.password_hash || ('0'.repeat(32) + ':' + '0'.repeat(128))).split(':');
    const candidate = await derive(password, salt, 64);
    if (!timingSafeEqual(candidate, Buffer.from(hash, 'hex')) || !staff) {
      return response.status(401).json({ error: 'Email or password is incorrect.' });
    }
    const token = randomBytes(32).toString('hex');
    await pool.query('DELETE FROM sessions WHERE expires <= now() OR token_hash = $1', [tokenHash(request)]);
    await pool.query('INSERT INTO sessions VALUES ($1, $2, $3)', [digest(token), staff.id, new Date(Date.now() + duration)]);
    await pool.query('DELETE FROM login_limits WHERE address = $1', [address]);
    response.cookie(cookieName, token, { ...cookie, maxAge: duration }).json({ email: staff.email });
  });

  app.use('/api/admin', async (request, response, next) => {
    const token = tokenHash(request);
    if (!token) return response.status(401).json({ error: 'Sign in to continue.' });
    const { rows: [staff] } = await pool.query(`
      SELECT email FROM sessions JOIN staff ON staff.id = sessions.staff_id
      WHERE token_hash = $1 AND expires > now()
    `, [token]);
    if (!staff) return response.status(401).json({ error: 'Sign in to continue.' });
    request.staff = staff;
    next();
  });
  app.get('/api/admin/session', (request, response) => response.json(request.staff));
  app.delete('/api/admin/session', async (request, response) => {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(request)]);
    response.clearCookie(cookieName, cookie).status(204).end();
  });
}
