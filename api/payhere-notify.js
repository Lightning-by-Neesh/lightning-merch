import { waitUntil } from '@vercel/functions';
import { serviceClient } from '../lib/admin-auth.js';
import { payHereConfig, verifyPayHereNotification } from '../lib/payhere.js';
import { backgroundSync, syncOrderToSheet } from '../lib/sheets.js';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const settings = payHereConfig();
  if (!settings) return response.status(503).end();
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers['content-type'] || '')) {
    return response.status(415).end();
  }

  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 16384) return response.status(413).end();
      chunks.push(Buffer.from(chunk));
    }
    const payment = verifyPayHereNotification(settings, new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
    if (!payment) return response.status(400).end();
    const { data, error } = await serviceClient().rpc('record_payhere_notification', payment);
    if (error) throw error;
    if (data.order_code) waitUntil(backgroundSync(syncOrderToSheet({ order_code: data.order_code })));
    return response.status(data.http).end();
  } catch (error) {
    console.error('PayHere notification failed', error.code || 'UNKNOWN');
    return response.status(503).end();
  }
}

export const config = { api: { bodyParser: false } };
