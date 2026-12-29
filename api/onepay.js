import { waitUntil } from '@vercel/functions';
import { serviceClient } from '../lib/admin-auth.js';
import { backgroundSync, syncOrderToSheet } from '../lib/sheets.js';
import { createOnePaySession, verifyOnePayPayment } from '../lib/onepay.js';

const receiptId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const txId = /^[a-zA-Z0-9_-]{6,120}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).end();
  const body = req.body || {};
  const callback = typeof body.transaction_id === 'string';
  if (callback ? !txId.test(body.transaction_id) : typeof body.requestId !== 'string' || !receiptId.test(body.requestId) ||
      !['start', 'status'].includes(body.action)) return res.status(400).end();
  try {
    const db = serviceClient();
    const credentials = JSON.parse(process.env.ONEPAY_CREDENTIALS);
    const query = db.from('orders').select('*');
    let { data: order, error } = await (callback
      ? query.eq('payment_method', 'onepay').eq('payment_reference', body.transaction_id)
      : query.eq('request_id', body.requestId)).maybeSingle();
    if (error) throw error;
    if (!order) return res.status(404).end();
    const update = async changes => {
      const { data, error } = await db.from('orders').update({
        ...changes, version: order.version + 1, updated_by: 'OnePay', updated_at: new Date().toISOString()
      }).eq('id', order.id).eq('version', order.version).select().maybeSingle();
      if (error) throw error;
      if (data) waitUntil(backgroundSync(syncOrderToSheet(data)));
      return data;
    };
    if (!callback && body.action === 'start') {
      if (order.payment_status !== 'pending_payment' || order.fulfillment_status === 'cancelled' ||
          order.payment_reference || order.whatsapp_sent_at) return res.status(409).json({error:'Check your existing payment or contact Lightning with your order code.'});
      if (order.payment_method !== 'onepay') {
        order = await update({ payment_method: 'onepay' });
        if (!order) return res.status(409).end();
      }
      const session = await createOnePaySession(order, credentials, 'https://www.lightning.lk/?receipt=' + order.order_code + '#order-confirmed');
      if (!txId.test(session.transactionId)) throw Error('Invalid transaction');
      if (!await update({payment_method:'onepay', payment_reference:session.transactionId})) return res.status(409).end();
      return res.status(200).json({ redirectUrl:session.redirectUrl });
    }
    let status = order.payment_status;
    if (order.payment_method === 'onepay' && order.payment_reference && status === 'pending_payment' &&
        await verifyOnePayPayment(order, order.payment_reference, credentials)) {
      if (!await update({payment_status:'paid'})) return res.status(409).end();
      status = 'paid';
    }
    if (callback) return res.status(200).json({received:true});
    return res.status(200).json({
      status, method: order.payment_method, cancelled: order.fulfillment_status === 'cancelled',
      orderCode: order.order_code, items: order.items, totalLkr: order.total_lkr
    });
  } catch (err) {
    const diagnostic = /^Gateway response \d{3}(?:: [a-z ]+)?$/.test(err.message) ? err.message : err.name;
    console.error('OnePay checkout', diagnostic);
    return res.status(503).json({error:'OnePay is temporarily unavailable. Keep your order code and try again.'}); }
}
