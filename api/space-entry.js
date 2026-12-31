import { createHash, timingSafeEqual } from 'node:crypto';

const entryPasswordHash = Buffer.from('68de5df44c1a31265881fd6d8872af0e99dac73b9c8676c9345d943afef946eb', 'hex');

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
    : entryPasswordHash;
  const entered = createHash('sha256').update(password).digest();
  if (!timingSafeEqual(entered, expected)) return response.status(401).end();
  return response.status(204).end();
}
