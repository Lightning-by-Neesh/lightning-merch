import { migrate, openDatabase } from './db.js';
import { passwordHash } from './auth.js';

const email = process.env.LIGHTNING_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.LIGHTNING_ADMIN_PASSWORD;
if (!process.env.DATABASE_URL || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password || password.length < 16 || password.length > 256) {
  throw new Error('Set DATABASE_URL, LIGHTNING_ADMIN_EMAIL and a password of 16–256 characters.');
}
const pool = openDatabase(process.env.DATABASE_URL);
try {
  await migrate(pool);
  await pool.query('INSERT INTO staff (email, password_hash) VALUES ($1, $2)', [email, await passwordHash(password)]);
  console.log('Staff account created.');
} finally {
  await pool.end();
}
