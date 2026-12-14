import { createHash, timingSafeEqual } from 'node:crypto';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const md5 = value => createHash('md5').update(value, 'utf8').digest('hex').toUpperCase();

export function payHereConfig(env = process.env) {
  const { PAYHERE_MODE: mode, PAYHERE_MERCHANT_ID: merchantId, PAYHERE_MERCHANT_SECRET: secret, PAYHERE_SITE_URL: site } = env;
  if (mode !== 'sandbox' || !/^\d+$/.test(merchantId || '') || !secret || !site) return null;
  let url;
  try { url = new URL(site); } catch { return null; }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null;
  if (['lightning.lk', 'www.lightning.lk'].includes(url.hostname.replace(/\.$/, ''))) return null;
  return { merchantId, secret, origin: url.origin };
}

export function payHereForm(settings, order) {
  const amount = (Number(order.total_lkr)).toFixed(2);
  const [firstName, ...surname] = order.name.trim().split(/\s+/);
  const currency = 'LKR';
  const orderReference = encodeURIComponent(order.order_code);
  return {
    action: 'https://sandbox.payhere.lk/pay/checkout',
    fields: {
      merchant_id: settings.merchantId,
      order_id: order.attempt_id,
      items: order.order_code,
      currency,
      amount,
      hash: md5(settings.merchantId + order.attempt_id + amount + currency + md5(settings.secret)),
      return_url: settings.origin + '/?payment=returned&order=' + orderReference + '#order-confirmed',
      cancel_url: settings.origin + '/?payment=cancelled&order=' + orderReference + '#order-confirmed',
      notify_url: settings.origin + '/api/payhere-notify',
      first_name: firstName,
      last_name: surname.join(' ') || firstName,
      email: order.email,
      phone: order.phone,
      address: order.address,
      city: order.city,
      country: 'Sri Lanka'
    }
  };
}

export function verifyPayHereNotification(settings, fields) {
  const signedFields = ['merchant_id', 'order_id', 'payhere_amount', 'payhere_currency', 'status_code', 'md5sig'];
  if (signedFields.some(field => fields.getAll(field).length !== 1) || fields.getAll('payment_id').length > 1) return null;
  const merchant = fields.get('merchant_id') || '';
  const order = fields.get('order_id') || '';
  const amount = fields.get('payhere_amount') || '';
  const currency = fields.get('payhere_currency') || '';
  const status = fields.get('status_code') || '';
  const payment = fields.get('payment_id') || '';
  const signature = fields.get('md5sig') || '';
  if (merchant !== settings.merchantId || !uuidPattern.test(order) || currency !== 'LKR' ||
      !/^\d{1,9}(\.\d{1,2})?$/.test(amount) || !['2', '0', '-1', '-2', '-3'].includes(status) ||
      !/^[a-f0-9]{32}$/i.test(signature) || ((payment || status === '2' || status === '-3') && !/^[a-z0-9_-]{1,80}$/i.test(payment))) return null;
  const expected = md5(merchant + order + amount + currency + status + md5(settings.secret));
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature.toUpperCase()))) return null;
  return { p_attempt: order, p_payment_id: payment, p_amount: amount, p_status: status };
}
