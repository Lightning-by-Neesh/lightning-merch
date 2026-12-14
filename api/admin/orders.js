import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { syncOrderToSheet, backgroundSync } from '../../lib/sheets.js';
import { waitUntil } from '@vercel/functions';

const orderColumns = 'id,order_code,customer_name,phone,email,residential_address,consent_at,items,total_lkr,payment_method,payment_city,payment_status,payment_reference,fulfillment_status,created_at,version,updated_at,updated_by,whatsapp_sent_at,whatsapp_sent_by';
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
        if (value && !values.includes(value) && !(field === 'payment_status' && value === 'charged_back')) return res.status(400).json({ error: 'Invalid status.' });
        if (value) query = query.eq(field, value);
      }
      const q = (url.searchParams.get('q') || '').replace(/[^\p{L}\p{N} @+.-]/gu, '').slice(0, 120);
      if (q) query = query.or(['order_code', 'customer_name', 'phone', 'email'].map(field => field + '.ilike.%' + q + '%').join(','));
      const { data, error, count } = await query.range((page - 1) * limit, page * limit - 1);
      if (error) throw error;
      return res.status(200).json({ orders: data, count, page, limit });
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
        if (field === 'phone' && (!/^[+\d ()-]+$/.test(value) || !/^\d{7,15}$/.test(value.replace(/\D/g, '')))) return res.status(400).json({ error: 'Invalid phone.' });
        if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return res.status(400).json({ error: 'Invalid email.' });
        update[field] = value;
      }
      if (Object.hasOwn(body, 'whatsapp_sent')) {
        if (typeof body.whatsapp_sent !== 'boolean') return res.status(400).json({ error: 'Invalid WhatsApp outreach status.' });
        update.whatsapp_sent = body.whatsapp_sent;
      }
      if (!Object.keys(update).length) return res.status(400).json({ error: 'No changes supplied.' });
      if (['payment_status', 'payment_reference', 'whatsapp_sent'].some(field => Object.hasOwn(update, field))) {
        const { data: current, error: readError } = await db.from('orders').select('payment_method,payment_status')
          .eq('order_code', body.orderCode).maybeSingle();
        if (readError) throw readError;
        if (current?.payment_method === 'payhere' &&
          (Object.hasOwn(update, 'whatsapp_sent') || Object.hasOwn(update, 'payment_reference') ||
           (update.payment_status !== 'refunded' || current.payment_status !== 'paid'))) {
          return res.status(400).json({ error: 'PayHere verifies payment status and reference. Record a refund here after processing it in PayHere.' });
        }
      }
      const { data, error } = await db.rpc('edit_admin_order', {
        p_code: body.orderCode, p_version: body.expectedVersion, p_editor: user.email, p_update: update
      });
      if (error?.code === '23514' && error.message === 'Wait for PayHere to confirm payment before fulfillment.') {
        return res.status(409).json({ error: error.message });
      }
      if (error) throw error;
      if (data.status === 409) return res.status(409).json({ error: 'This order was updated by someone else. Refresh orders and try again.' });
      if (data.status === 404) return res.status(404).json({ error: 'Order not found.' });
      if (data.status === 400) return res.status(400).json({ error: data.error });
      const order = Object.fromEntries(orderColumns.split(',').map(field => [field, data.order[field]]));
      waitUntil(backgroundSync(syncOrderToSheet(order)));
      return res.status(200).json({ order });
    }
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Unsupported method.' });
  } catch { return res.status(503).json({ error: 'Orders are temporarily unavailable.' }); }
}

export const config = { api: { bodyParser: false } };
