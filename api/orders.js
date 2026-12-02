import { createClient } from '@supabase/supabase-js';
import { products, sizes } from '../lib/catalog.js';

const productsBySlug = new Map(products.map(product => [product.slug, product]));
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
  const customerName = requiredText(payload.customerName, 2, 120, 'full name');
  const phone = requiredText(payload.phone, 7, 30, 'phone number');
  const email = requiredText(payload.email, 3, 254, 'email address');
  if (!emailPattern.test(email)) throw new OrderError(400, 'Enter a valid email address.');
  const residentialAddress = requiredText(payload.residentialAddress, 5, 500, 'residential address');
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
  return { requestId: payload.requestId, customerName, phone, email, residentialAddress, items };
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

export async function createOrder(supabase, payload) {
  const order = validateOrder(payload);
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
  if (!error) return { status: 201, summary: summarize(data) };
  if (error.code !== '23505') throw error;

  const { data: existing, error: lookupError } = await supabase.from('orders')
    .select('order_code,items,total_lkr,payment_method,payment_status,created_at,customer_name,phone,email,residential_address')
    .eq('request_id', order.requestId)
    .maybeSingle();
  if (lookupError || !existing) throw lookupError || error;

  const sameItems = existing.items.length === order.items.length && order.items.every(item =>
    existing.items.some(saved => saved.slug === item.slug && saved.size === item.size && saved.quantity === item.quantity));
  if (!sameItems || existing.customer_name !== order.customerName || existing.phone !== order.phone ||
      existing.email !== order.email || existing.residential_address !== order.residentialAddress) {
    throw new OrderError(409, 'This checkout was already submitted with different details. Retry with the original details.');
  }
  return { status: 200, summary: summarize(existing) };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Use POST to place an order.' });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
    return response.status(415).json({ error: 'Send order details as JSON.' });
  }

  let payload;
  try {
    payload = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
  } catch {
    return response.status(400).json({ error: 'The order details could not be read.' });
  }

  try {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return response.status(503).json({ error: 'Checkout is temporarily unavailable.' });
    client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { status, summary } = await createOrder(client, payload);
    return response.status(status).json(summary);
  } catch (error) {
    if (error instanceof OrderError) return response.status(error.status).json({ error: error.message });
    console.error('Order persistence failed', error.code || 'UNKNOWN');
    return response.status(500).json({ error: 'We could not confirm your order. Try again with the same details.' });
  }
}
