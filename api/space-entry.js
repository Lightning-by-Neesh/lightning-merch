import { createHash, timingSafeEqual } from 'node:crypto';

const temporaryPasswordHash = Buffer.from('f17f6b658c4b6feb54250a4266ee642d39b6ca2e2fbc7714a6dc36ae6e6b7c9a', 'hex');

export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const password = request.body?.password;
  if (typeof password !== 'string' || password.length > 128) return response.status(400).end();
  const expected = process.env.SPACE_ENTRY_PASSWORD
    ? createHash('sha256').update(process.env.SPACE_ENTRY_PASSWORD).digest()
    : temporaryPasswordHash;
  const entered = createHash('sha256').update(password).digest();
  if (!timingSafeEqual(entered, expected)) return response.status(401).end();
  return response.status(204).end();
}
