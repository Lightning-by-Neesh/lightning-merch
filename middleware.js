import { next, rewrite } from '@vercel/functions';

export default function middleware(request) {
  if (request.method === 'POST') return rewrite(new URL('/api/onepay', request.url));
  return next();
}

export const config = { matcher: '/' };
