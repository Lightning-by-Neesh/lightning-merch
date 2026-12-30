import { products } from '../lib/catalog.js';
import { waitUntil } from '@vercel/functions';
import { requireAdmin, serviceClient } from '../lib/admin-auth.js';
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
  const adminCheck = !callback && body.action === 'reconcile';
  if (adminCheck) {
    if (!await requireAdmin(req, res, {parsed:true})) return;
    if (!/^LTG-\d+$/.test(body.orderCode)) return res.status(400).end();
  } else if (callback ? !txId.test(body.transaction_id) : typeof body.requestId !== 'string' || !receiptId.test(body.requestId) ||
      !['start', 'status'].includes(body.action)) return res.status(400).end();
  try {
    const db = serviceClient();
    const credentials = JSON.parse(process.env.ONEPAY_CREDENTIALS);
    const query = db.from('orders').select('*');
    let { data: order, error } = await (callback
      ? query.eq('payment_method', 'onepay').eq('payment_reference', body.transaction_id)
      : adminCheck ? query.eq('order_code', body.orderCode)
      : query.eq('request_id', body.requestId)).maybeSingle();
    if (error) throw error;
    if (!order) return res.status(404).end();
    const update = async (changes, editor = 'OnePay') => {
      const { data, error } = await db.from('orders').update({
        ...changes, version: order.version + 1, updated_by: editor, updated_at: new Date().toISOString()
      }).eq('id', order.id).eq('version', order.version).select().maybeSingle();
      if (error) throw error;
      if (data) waitUntil(backgroundSync(syncOrderToSheet(data)));
      return data;
    };
    if (!callback && body.action === 'start') {
      if (body.version !== undefined && body.version !== order.version) {
        return res.status(409).json({error:'Checkout changed in another tab. Review your details and try again.'});
      }
      if (order.payment_status !== 'pending_payment' || order.fulfillment_status === 'cancelled' ||
          order.payment_reference || order.whatsapp_sent_at) return res.status(409).json({error:'Check your existing payment or contact Lightning with your order code.'});
      if (order.items.some(item => {
        const product = products.find(product => product.slug === item.slug);
        return !product || product.priceLkr * item.quantity !== item.lineTotalLkr;
      })) return res.status(409).json({error:'Price changed. Please start a new checkout.'});
      // Claim even a retry before calling the gateway. Expire abandoned claims
      // after the gateway timeout so a stopped function cannot block the order.
      const starting = 'OnePay starting';
      const busy = () => res.status(409).json({error: 'Checkout already in progress. Check the original tab.'});
      if (order.updated_by === starting && Date.now() - Date.parse(order.updated_at) < 30000) return busy();
      order = await update({ payment_method: 'onepay' }, starting);
      if (!order) return busy();
      let session;
      try {
        session = await createOnePaySession(order, credentials, 'https://www.lightning.lk/?receipt=' + order.order_code + '#order-confirmed');
      } catch (error) {
        await update({ payment_method: 'onepay' });
        if (error.message === 'Gateway response 400: email') {
          return res.status(422).json({error:'Please check your email address or use another email and retry.'});
        }
        if (error.message === 'Gateway response 400: phone' || error.message === 'Gateway response 400: name') {
          return res.status(422).json({error:'Check your full name and phone number including country code.'});
        }
        throw error;
      }
      if (!txId.test(session.transactionId)) throw Error('Invalid transaction');
      if (!await update({payment_method:'onepay', payment_reference:session.transactionId})) return res.status(409).end();
      return res.status(200).json({ redirectUrl:session.redirectUrl });
    }
    let status = order.payment_status;
    if (order.payment_method === 'onepay' && order.payment_reference && status === 'pending_payment' &&
        await verifyOnePayPayment(order, order.payment_reference, credentials)) {
      const reference = order.payment_reference;
      // Another callback or an admin edit may commit during verification.
      for (let attempt = 0; attempt < 3; attempt++) {
        const saved = await update({payment_status: 'paid'});
        if (saved) {
          order = saved;
          break;
        }
        const latest = await db.from('orders').select('*').eq('id', order.id).maybeSingle();
        if (latest.error) throw latest.error;
        const current = latest.data;
        if (!current || current.payment_reference !== reference || current.payment_method !== 'onepay' ||
            current.total_lkr !== order.total_lkr) return res.status(409).end();
        order = current;
        if (order.payment_status !== 'pending_payment') break;
      }
      status = order.payment_status;
      if (status === 'pending_payment') return res.status(409).end();
    }
    if (callback) return res.status(200).json({received:true});
    return res.status(200).json({
      status, method: order.payment_method, cancelled: order.fulfillment_status === 'cancelled',
      orderCode: order.order_code, items: order.items, totalLkr: order.total_lkr
    });
  } catch (err) {
    const diagnostic = /^Gateway response \d{3}(?:: [a-z ]+)?$/.test(err.message) ? err.message : err.name;
    console.error('OnePay checkout', diagnostic);
    return res.status(503).json({error:'OnePay is temporarily unavailable. Keep your order code and contact Lightning if this continues.'}); }
}
