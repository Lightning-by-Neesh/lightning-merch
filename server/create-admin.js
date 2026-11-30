import { migrate, openDatabase } from './db.js';
import { passwordHash, staffCredentials } from './auth.js';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to connect to PostgreSQL.');
const { email, password } = staffCredentials(process.env.LIGHTNING_ADMIN_EMAIL, process.env.LIGHTNING_ADMIN_PASSWORD);
const pool = openDatabase(process.env.DATABASE_URL);
try {
  await migrate(pool);
  await pool.query('INSERT INTO staff (email, password_hash) VALUES ($1, $2)', [email, await passwordHash(password)]);
  console.log('Staff account created.');
} finally {
  await pool.end();
}
