import { waitUntil } from '@vercel/functions';
import { backgroundSync, syncOrderToSheet } from '../lib/sheets.js';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { products, sizes } from '../lib/catalog.js';
import { payHereConfig, uuidPattern } from '../lib/payhere.js';

const productsBySlug = new Map(products.map(product => [product.slug, product]));
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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

function validateOrder(payload) {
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
  if (!/^[+\d ()-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
    throw new OrderError(400, 'Enter a phone number containing 7 to 15 digits.');
  }
  if (!emailPattern.test(email)) throw new OrderError(400, 'Enter a valid email address.');
  const residentialAddress = requiredText(payload.residentialAddress, 5, 500, 'residential address');
  const city = requiredText(cleanLine(payload.city), 2, 80, 'city');
  if (payload.consentGiven !== true) throw new OrderError(400, 'Please give your consent before placing an order.');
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
  return { requestId: payload.requestId, customerName, phone, email, residentialAddress, city, items };
}

function summarize(order) {
  return {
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
    .select('order_code,items,total_lkr,payment_method,payment_status,created_at,customer_name,phone,email,residential_address,payment_city')
    .eq('request_id', order.requestId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing) return null;

  if (existing.payment_method !== 'payhere') {
    throw new OrderError(409, 'This cart already has a bank transfer order. Contact Lightning before placing it again.');
  }
  const sameItems = existing.items.length === order.items.length && order.items.every(item =>
    existing.items.some(saved => saved.slug === item.slug && saved.size === item.size && saved.quantity === item.quantity));
  if (!sameItems || existing.customer_name !== order.customerName || existing.phone !== order.phone ||
      existing.email !== order.email || existing.residential_address !== order.residentialAddress || existing.payment_city !== order.city) {
    throw new OrderError(409, 'This checkout was already submitted with different details. Retry with the original details.');
  }
  return { status: 200, summary: summarize(existing) };
}

async function insertOrder(supabase, order) {
  const { data, error } = await supabase.rpc('create_payhere_order', {
    p_request_id: order.requestId,
    p_customer_name: order.customerName,
    p_phone: order.phone,
    p_email: order.email,
    p_residential_address: order.residentialAddress,
    p_consent_given: true,
    p_city: order.city,
    p_items: order.items,
    p_total_lkr: order.items.reduce((total, item) => total + item.lineTotalLkr, 0)
  });
  if (!error) return { status: 201, summary: summarize(data) };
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
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const settings = payHereConfig();
  if (request.method === 'GET') {
    if (!settings || !url || !key || request.headers.host !== new URL(settings.origin).host) {
      return response.status(200).json({ available: false });
    }
    try {
      client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data, error } = await client.rpc('payhere_checkout_ready');
      return response.status(200).json({ available: !error && data === true });
    } catch {
      return response.status(200).json({ available: false });
    }
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'Use POST to place an order.' });
  }
  if (!settings || !url || !key) return response.status(503).json({ error: 'PayHere Sandbox is not configured on this staging site.' });
  if (request.headers.origin !== settings.origin) return response.status(403).json({ error: 'Open the storefront on its payment domain.' });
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
    client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const forwarded = request.headers['x-vercel-forwarded-for'] || request.socket?.remoteAddress || '';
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
