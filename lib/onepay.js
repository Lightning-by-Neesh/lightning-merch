import { createHash } from 'node:crypto';

async function post(path, body, token, send) {
  const response = await send('https://api.onepay.lk/v3/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok || (path === 'checkout/link/' && !result.redirect_url && !result.data?.gateway?.redirect_url)) {
    // Expose only known validation categories, never credential values or buyer details.
    const detail = JSON.stringify(result.message ?? result.error ?? '').toLowerCase();
    const reason = ['reference', 'hash', 'phone', 'app id', 'app token', 'amount', 'email', 'redirect', 'authorization', 'app state', 'domain', 'url', 'callback', 'invalid app', 'payment method', 'currency', 'name', 'sandbox', 'application', 'limit'].find(key => detail.includes(key));
    throw new Error('Gateway response ' + response.status + (reason ? ': ' + reason : ''));
  }
  return result;
}

export async function createOnePaySession(order, credentials, returnUrl, send = fetch) {
  const { appId, token, salt } = credentials;
  if (!appId || !token || !salt) throw new Error('OnePay credentials required');
  const amount = Number(order.total_lkr).toFixed(2);
  const [first, ...rest] = order.customer_name.trim().split(/\s+/);
  const phone = order.phone.replace(/[\s()-]/g, '').replace(/^0(?=\d{9}$)/, '+94');
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error('International phone number required');
  const result = await post('checkout/link/', {
    app_id: appId, currency: 'LKR', amount,
    hash: createHash('sha256').update(appId + 'LKR' + amount + salt).digest('hex'),
    reference: order.order_code.length >= 10 ? order.order_code : 'Lightning-' + order.order_code, customer_first_name: first,
    customer_last_name: rest.join(' ') || first, customer_email: order.email,
    customer_phone_number: phone, transaction_redirect_url: returnUrl
  }, token, send);
  const transactionId = result.data?.ipg_transaction_id ?? result.onepay_transaction_id;
  const redirect = new URL(result.data?.gateway?.redirect_url ?? result.redirect_url);
  if (!transactionId || redirect.protocol !== 'https:' || redirect.username || redirect.password ||
      !(redirect.hostname === 'onepay.lk' || redirect.hostname.endsWith('.onepay.lk'))) {
    throw new Error('Invalid OnePay checkout response');
  }
  return { transactionId, redirectUrl: redirect.href };
}

export async function verifyOnePayPayment(order, transactionId, credentials, send = fetch) {
  const result = await post('transaction/status/', {
    app_id: credentials.appId, onepay_transaction_id: transactionId
  }, credentials.token, send);
  const payment = result.data ?? result;
  return [true, 1, '1', 'true'].includes(payment.status) &&
    (payment.ipg_transaction_id === undefined || payment.ipg_transaction_id === transactionId) &&
    payment.currency === 'LKR' && Number(payment.amount) === Number(order.total_lkr);
}
