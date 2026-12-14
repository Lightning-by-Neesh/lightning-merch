import { serviceClient } from '../lib/admin-auth.js';
import { payHereConfig, payHereForm, uuidPattern } from '../lib/payhere.js';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).end();
  }

  // The random checkout request ID stays in browser storage and travels in a header.
  const token = /^Bearer (.+)$/.exec(request.headers.authorization || '')?.[1] || '';
  if (!uuidPattern.test(token)) return response.status(401).json({ error: 'Order access has expired.' });
  const settings = payHereConfig();
  if (request.method === 'POST') {
    if (!settings) return response.status(503).json({ error: 'Online payment is temporarily unavailable.' });
    if (request.headers.origin !== settings.origin) {
      return response.status(403).json({ error: 'Open the storefront on its payment domain.' });
    }
  }

  try {
    const db = serviceClient();
    if (request.method === 'POST') {
      const { data, error } = await db.rpc('start_payhere_payment', { p_request_id: token });
      if (error) throw error;
      if (data.http !== 200) return response.status(data.http).json({
        error: data.http === 409 ? 'A payment has already started. Check your payment status below.' : 'Order not found.'
      });
      return response.status(200).json(payHereForm(settings, data));
    }

    const { data, error } = await db.from('orders').select('id,payment_status')
      .eq('request_id', token).eq('payment_method', 'payhere').maybeSingle();
    if (error) throw error;
    if (!data) return response.status(404).json({ error: 'Order not found.' });
    const { count, error: attemptsError } = await db.from('payhere_attempts').select('id', { count: 'exact', head: true })
      .eq('order_id', data.id).eq('status', 'pending');
    if (attemptsError) throw attemptsError;
    const canPay = Boolean(settings) && !count && ['pending_payment', 'failed'].includes(data.payment_status);
    return response.status(200).json({ status: data.payment_status, canPay });
  } catch (error) {
    console.error('PayHere checkout request failed', error.code || 'UNKNOWN');
    return response.status(503).json({ error: 'Payment status is temporarily unavailable.' });
  }
}
