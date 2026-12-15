import { createHash, timingSafeEqual } from 'node:crypto';

const temporaryPasswordHash = Buffer.from('f1947f79fdfb8046150959ca09cdd05cb53672ad4c0f49a87bbc7cddf5c91293', 'hex');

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
