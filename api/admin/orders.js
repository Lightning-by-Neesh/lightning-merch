import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { syncOrderToSheet, backgroundSync } from '../../lib/sheets.js';
import { waitUntil } from '@vercel/functions';

const payments = ['pending_payment', 'paid', 'failed', 'refunded'];
const fulfillments = ['new', 'packed', 'dispatched', 'cancelled'];
export default async function handler(req, res) {
  try {
    if (!await requireAdmin(req, res)) return;
    const db = serviceClient();
    if (req.method === 'GET') {
      const url = new URL(req.url, 'https://' + req.headers.host);
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
      let query = db.from('orders').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
      for (const [field, values] of [['payment_status', payments], ['fulfillment_status', fulfillments]]) {
        const value = url.searchParams.get(field);
        if (value && !values.includes(value)) return res.status(400).json({ error: 'Invalid status.' });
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
      const update = {};
      const allowed = ['orderCode', 'payment_status', 'fulfillment_status', 'payment_reference', 'phone', 'email', 'residential_address'];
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
      if (!Object.keys(update).length) return res.status(400).json({ error: 'No changes supplied.' });
      const { data, error } = await db.from('orders').update(update).eq('order_code', body.orderCode).select('*').maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Order not found.' });
      waitUntil(backgroundSync(syncOrderToSheet(data)));
      return res.status(200).json({ order: data });
    }
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Unsupported method.' });
  } catch { return res.status(503).json({ error: 'Orders are temporarily unavailable.' }); }
}
