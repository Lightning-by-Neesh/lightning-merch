import paymentHandler from '../onepay.js';
import { validEmail, emailHint } from '../../lib/contact.js';
import { paymentPhone, phoneHint } from '../../lib/phone.js';
import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { syncOrderToSheet, backgroundSync } from '../../lib/sheets.js';
import { waitUntil } from '@vercel/functions';

const orderColumns = 'id,order_code,customer_name,phone,email,residential_address,consent_at,items,total_lkr,payment_method,payment_status,payment_reference,fulfillment_status,created_at,version,updated_at,updated_by,whatsapp_sent_at,whatsapp_sent_by';
const payments = ['pending_payment', 'paid', 'failed', 'refunded'];
const fulfillments = ['new', 'packed', 'dispatched', 'cancelled'];
export default async function handler(req, res) {
  try {
    const user = await requireAdmin(req, res);
    if (!user) return;
    const db = serviceClient();
    if (req.method === 'GET') {
      const url = new URL(req.url, 'https://' + req.headers.host);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      const page = Number(url.searchParams.get('page') ?? 1);
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isSafeInteger(page * limit)) {
        return res.status(400).json({ error: 'Invalid pagination.' });
      }
      let query = db.from('orders').select(orderColumns, { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
      for (const [field, values] of [['payment_status', payments], ['fulfillment_status', fulfillments]]) {
        const value = url.searchParams.get(field);
        if (value && !values.includes(value)) return res.status(400).json({ error: 'Invalid status.' });
        if (value) query = query.eq(field, value);
      }
      const q = (url.searchParams.get('q') || '').replace(/[^\p{L}\p{N} @+.-]/gu, '').slice(0, 120);
      if (q) query = query.or(['order_code', 'customer_name', 'phone', 'email'].map(field => field + '.ilike.%' + q + '%').join(','));
      const { data, error, count } = await query.range((page - 1) * limit, page * limit - 1);
      if (error) throw error;
      const sheetsEnabled = Boolean(process.env.GOOGLE_SHEET_ID && process.env.GOOGLE_SHEETS_CLIENT_EMAIL && process.env.GOOGLE_SHEETS_PRIVATE_KEY);
      return res.status(200).json({ orders: data, count, page, limit, sheetsEnabled });
    }
    if (req.method === 'POST') {
      if (req.body?.action !== 'reconcile' || !/^LTG-\d+$/.test(req.body.orderCode)) {
        return res.status(400).json({error:'Choose an order.'});
      }
      const {data, error} = await db.from('orders').select('request_id')
        .eq('order_code', req.body.orderCode).eq('payment_method','onepay').maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({error:'OnePay order not found.'});
      // Use the receipt verification path without exposing the private request ID.
      return await paymentHandler({method:'POST', headers:req.headers,
        body:{action:'status', requestId:data.request_id}}, res);
    }
    if (req.method === 'PATCH') {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || !/^LTG-\d+$/.test(body.orderCode)) return res.status(400).json({ error: 'Choose an order.' });
      if (!Number.isInteger(body.expectedVersion) || body.expectedVersion < 1 || body.expectedVersion >= 2147483647) {
        return res.status(400).json({ error: 'A valid order version is required.' });
      }
      const update = {};
      const allowed = ['orderCode', 'expectedVersion', 'payment_status', 'fulfillment_status', 'payment_reference', 'phone', 'email', 'residential_address', 'whatsapp_sent'];
      if (Object.keys(body).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'That field cannot be edited.' });
      for (const [field, values] of [['payment_status', payments], ['fulfillment_status', fulfillments]]) {
        if (body[field] !== undefined) {
          if (!values.includes(body[field])) return res.status(400).json({ error: 'Invalid status.' });
          update[field] = body[field];
        }
      }
      for (const [field, min, max] of [['payment_reference', 0, 120], ['phone', 7, 30], ['email', 3, 254], ['residential_address', 5, 500]]) {
        if (body[field] === undefined) continue;
        if (typeof body[field] !== 'string') return res.status(400).json({ error: 'Invalid ' + field });
        const value = (field === 'residential_address' ? body[field] : body[field].replace(/[\r\n]/g, '')).trim();
        if (value.length < min || value.length > max || value.includes('\0')) return res.status(400).json({ error: 'Invalid ' + field });
        if (field === 'phone' && !paymentPhone(value)) return res.status(400).json({ error: phoneHint });
        if (field === 'email' && !validEmail(value)) return res.status(400).json({ error: emailHint });
        update[field] = value;
      }
      if (Object.hasOwn(body, 'whatsapp_sent')) {
        if (typeof body.whatsapp_sent !== 'boolean') return res.status(400).json({ error: 'Invalid WhatsApp outreach status.' });
        update.whatsapp_sent = body.whatsapp_sent;
      }
      if (!Object.keys(update).length) return res.status(400).json({ error: 'No changes supplied.' });
      const editsPayment = ['payment_reference', 'payment_status', 'whatsapp_sent'].some(key => key in update);
      const fulfilling = ['packed', 'dispatched'].includes(update.fulfillment_status);
      const {data: existing, error: readError} = await db.from('orders')
        .select('payment_method,payment_status,updated_by,updated_at,items').eq('order_code', body.orderCode).maybeSingle();
      if (readError) throw readError;
      if (existing?.updated_by === 'OnePay starting' && Date.now() - Date.parse(existing.updated_at) < 30000) {
        return res.status(409).json({error: 'Payment is starting. Refresh before editing this order.'});
      }
      if (fulfilling && existing?.items.some(item => item.slug === 'payment-test')) {
        return res.status(409).json({error: 'Test orders have no merchandise to fulfill.'});
      }
      if (editsPayment || fulfilling) {
        if (fulfilling && (update.payment_status ?? existing?.payment_status) !== 'paid') {
          return res.status(409).json({error: 'Confirm payment before packing or dispatching this order.'});
        }
        if (editsPayment && existing?.payment_method === 'onepay') return res.status(409).json({error:'OnePay manages this payment.'});
      }
      const { data, error } = await db.rpc('edit_admin_order', {
        p_code: body.orderCode, p_version: body.expectedVersion, p_editor: user.email, p_update: update
      });
      if (error) throw error;
      if (data.status === 409) return res.status(409).json({ error: 'This order was updated by someone else. Refresh orders and try again.' });
      if (data.status === 404) return res.status(404).json({ error: 'Order not found.' });
      if (data.status === 400) return res.status(400).json({ error: data.error });
      const order = Object.fromEntries(orderColumns.split(',').map(field => [field, data.order[field]]));
      waitUntil(backgroundSync(syncOrderToSheet(order)));
      return res.status(200).json({ order });
    }
    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ error: 'Unsupported method.' });
  } catch { return res.status(503).json({ error: 'Orders are temporarily unavailable.' }); }
}

export const config = { api: { bodyParser: false } };
