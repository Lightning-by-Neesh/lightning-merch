import { createHash, timingSafeEqual } from 'node:crypto';

export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const password = request.body?.password;
  if (typeof password !== 'string' || password.length > 128) return response.status(400).end();
  if (!process.env.SPACE_ENTRY_PASSWORD) return response.status(410).end();
  const expected = createHash('sha256').update(process.env.SPACE_ENTRY_PASSWORD).digest();
  const entered = createHash('sha256').update(password).digest();
  if (!timingSafeEqual(entered, expected)) return response.status(401).end();
  return response.status(204).end();
}
