import { validEmail, emailHint, validName } from '../lib/contact.js';
import { paymentPhone, phoneHint } from '../lib/phone.js';
import { waitUntil } from '@vercel/functions';
import { backgroundSync, syncOrderToSheet } from '../lib/sheets.js';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { products, sizes } from '../lib/catalog.js';

const productsBySlug = new Map(products.map(product => [product.slug, product]));
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let client;

class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requiredText(value, min, max, label) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length < min || trimmed.length > max || trimmed.includes('\0')) {
    throw new OrderError(400, `Enter a valid ${label} (${min}–${max} characters).`);
  }
  return trimmed;
}

export function validateBuyer(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new OrderError(400, 'Enter your order details.');
  }
  if (payload.company !== undefined && payload.company !== '') {
    throw new OrderError(400, 'This order could not be accepted.');
  }
  if (typeof payload.requestId !== 'string' || !uuidPattern.test(payload.requestId)) {
    throw new OrderError(400, 'The checkout session is invalid. Return to your cart and try again.');
  }
  const cleanLine = value => typeof value === 'string' ? value.replace(/[\r\n]/g, '') : value;
  const customerName = requiredText(cleanLine(payload.customerName), 2, 120, 'full name');
  const phone = requiredText(cleanLine(payload.phone), 7, 30, 'phone number');
  const email = requiredText(cleanLine(payload.email), 3, 254, 'email address');
  if (!paymentPhone(phone)) throw new OrderError(400, phoneHint);
  if (!validEmail(email)) throw new OrderError(400, emailHint);
  if (!validName(customerName)) throw new OrderError(400, 'Enter your full name.');
  const residentialAddress = requiredText(payload.residentialAddress, 5, 500, 'residential address');
  if (payload.consentGiven !== true) throw new OrderError(400, 'Please give your consent before placing an order.');
  return { requestId: payload.requestId, customerName, phone, email, residentialAddress };
}

export function validateOrder(payload) {
  const buyer = validateBuyer(payload);
  if (!Array.isArray(payload.items) || !payload.items.length || payload.items.length > 20) {
    throw new OrderError(400, 'Add between 1 and 20 product and size combinations.');
  }

  const seen = new Set();
  const items = payload.items.map(item => {
    const product = productsBySlug.get(item?.slug);
    const { size, quantity } = item || {};
    if (!product || !sizes.includes(size) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new OrderError(400, 'Choose a valid product and size with a quantity from 1 to 20.');
    }
    const key = product.slug + ':' + size;
    if (seen.has(key)) throw new OrderError(400, 'Use one line for each product and size.');
    seen.add(key);
    return {
      slug: product.slug, name: product.name, size, quantity,
      unitPriceLkr: product.priceLkr, lineTotalLkr: product.priceLkr * quantity
    };
  });
  return { ...buyer, items };
}

function summarize(order) {
  return {
    version: order.version ?? 1,
    orderCode: order.order_code,
    items: order.items,
    totalLkr: order.total_lkr,
    currency: 'LKR',
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    createdAt: order.created_at
  };
}

async function findReplay(supabase, order) {
  const { data: existing, error: lookupError } = await supabase.from('orders')
    .select('order_code,items,total_lkr,payment_method,payment_status,created_at,customer_name,phone,email,residential_address,version,updated_by,updated_at,payment_reference,fulfillment_status,whatsapp_sent_at')
    .eq('request_id', order.requestId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing) return null;

  const sameItems = existing.items.length === order.items.length && order.items.every(item =>
    existing.items.some(saved => saved.slug === item.slug && saved.size === item.size && saved.quantity === item.quantity));
  if (existing.payment_reference || existing.payment_status !== 'pending_payment' ||
      existing.fulfillment_status !== 'new' || existing.whatsapp_sent_at) {
    return { status: 200, summary: { ...summarize(existing), reviewPayment: true } };
  }
  const starting = existing.updated_by === 'OnePay starting';
  if (starting && Date.now() - Date.parse(existing.updated_at) < 30000) {
    throw new OrderError(409, 'Payment is opening. Check your other tab or retry in a moment.');
  }
  if (!sameItems || order.items.some(item => !existing.items.some(saved =>
    saved.slug === item.slug && saved.size === item.size && saved.lineTotalLkr === item.lineTotalLkr))) {
    return { status: 409, summary: { refreshCart: true, error: 'Your cart changed. Review the current total and continue.' } };
  }
  if (existing.email !== order.email || existing.phone !== order.phone ||
      existing.customer_name !== order.customerName || existing.residential_address !== order.residentialAddress) {
    if (!starting && !['', 'OnePay', 'Checkout email correction', 'Checkout contact correction'].includes(existing.updated_by)) {
      throw new OrderError(409, 'Lightning updated this order. Please contact us with ' + existing.order_code + '.');
    }
    const { data, error } = await supabase.from('orders')
      .update({residential_address: order.residentialAddress, customer_name: order.customerName, phone: order.phone, email: order.email, version: existing.version + 1, updated_at: new Date().toISOString(), updated_by: 'Checkout contact correction'})
      .eq('request_id', order.requestId).eq('version', existing.version)
      .eq('payment_reference', '').eq('payment_status', 'pending_payment')
      .select('*').maybeSingle();
    if (error) throw error;
    if (!data) throw new OrderError(409, 'Order changed. Check payment status before retrying.');
    waitUntil(backgroundSync(syncOrderToSheet(data)));
    return { status: 200, summary: summarize(data) };
  }
  return { status: 200, summary: summarize(existing) };
}

export async function insertOrder(supabase, order) {
  const { data, error } = await supabase.rpc('create_checkout_order', {
    p_request_id: order.requestId,
    p_customer_name: order.customerName,
    p_phone: order.phone,
    p_email: order.email,
    p_residential_address: order.residentialAddress,
    p_consent_given: true,
    p_items: order.items,
    p_total_lkr: order.items.reduce((total, item) => total + item.lineTotalLkr, 0)
  });
  if (!error) {
    // Older installations default to bank transfer. Only initialize a just-inserted
    // reservation, never a replay or a previously saved order.
    if (data.payment_method === 'whatsapp_bank_transfer') {
      const { error: initError } = await supabase.from('orders').update({ payment_method: 'onepay' })
        .eq('request_id', order.requestId).eq('order_code', data.order_code).eq('version', 1)
        .eq('payment_method', data.payment_method).eq('payment_status', 'pending_payment')
        .eq('payment_reference', '').is('whatsapp_sent_at', null);
      if (initError) throw initError;
    }
    return { status: 201, summary: summarize({ ...data, payment_method: 'onepay' }) };
  }
  if (error.code !== '23505') throw error;

  const replay = await findReplay(supabase, order);
  if (replay) return replay;
  throw error;
}

export async function createOrder(supabase, payload) {
  return insertOrder(supabase, validateOrder(payload));
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method === 'GET') {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return response.status(200).json({ available: false });
    try {
      client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const { error } = await client.from('orders').select('id', { head: true }).limit(1);
      return response.status(200).json({ available: !error });
    } catch {
      return response.status(200).json({ available: false });
    }
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'Use POST to place an order.' });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
    return response.status(415).json({ error: 'Send order details as JSON.' });
  }

  let payload;
  try {
    const declaredLength = Number(request.headers['content-length']);
    if (declaredLength > 16384) return response.status(413).json({ error: 'Your order details are too long. Please shorten them and try again.' });
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 16384) return response.status(413).json({ error: 'Your order details are too long. Please shorten them and try again.' });
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return response.status(400).json({ error: 'The order details could not be read.' });
  }

  try {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return response.status(503).json({ error: 'Checkout is temporarily unavailable.' });
    client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const forwarded = request.headers['x-vercel-forwarded-for'] || request.headers['x-forwarded-for'] || request.socket?.remoteAddress || '';
    const ip = String(forwarded).split(',')[0].trim();
    if (!isIP(ip)) return response.status(400).json({ error: 'We could not verify your connection. Please try again.' });
    const order = validateOrder(payload);
    const replay = await findReplay(client, order);
    if (replay) return response.status(replay.status).json(replay.summary);

    const ipHash = createHmac('sha256', key).update(ip).digest('hex');
    const { data: retryAfter, error: limitError } = await client.rpc('check_order_rate_limit_v2', { p_ip_hash: ipHash });
    if (limitError || !Number.isInteger(retryAfter)) throw limitError || new Error('Invalid rate limit response');
    if (retryAfter > 0) {
      const committed = await findReplay(client, order);
      if (committed) return response.status(committed.status).json(committed.summary);
      response.setHeader('Retry-After', String(retryAfter));
      const minutes = Math.ceil(retryAfter / 60);
      return response.status(429).json({ error: `Too many order attempts. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.` });
    }
    const { status, summary } = await insertOrder(client, order);
    if (status === 201) {
      waitUntil(backgroundSync((async () => {
        const { data, error } = await client.from('orders').select('*').eq('request_id', payload.requestId).single();
        if (error) throw error;
        await syncOrderToSheet(data);
      })()));
    }
    return response.status(status).json(summary);
  } catch (error) {
    if (error instanceof OrderError) return response.status(error.status).json({ error: error.message });
    console.error('Order persistence failed', error.code || 'UNKNOWN');
    return response.status(500).json({ error: 'We could not confirm your order. Try again with the same details.' });
  }
}

export const config = { api: { bodyParser: false } };
