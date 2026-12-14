import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { payHereConfig, payHereForm, verifyPayHereNotification } from '../lib/payhere.js';

const env = {
  PAYHERE_MODE: 'sandbox',
  PAYHERE_SITE_URL: 'https://staging.example.test',
  PAYHERE_MERCHANT_ID: '123456',
  PAYHERE_MERCHANT_SECRET: 'local-test-secret'
};
const settings = payHereConfig(env);
const attempt = '5f1857cc-5b10-48d2-9244-c01539d44248';
const md5 = value => createHash('md5').update(value).digest('hex').toUpperCase();

function callback(status = '2') {
  return new URLSearchParams({
    merchant_id: '123456', order_id: attempt, payhere_amount: '3500.00',
    payhere_currency: 'LKR', status_code: status, payment_id: 'TEST-123',
    md5sig: md5('123456' + attempt + '3500.00LKR' + status + md5(env.PAYHERE_MERCHANT_SECRET))
  });
}

test('only a distinct HTTPS staging origin and Sandbox credentials are accepted', () => {
  assert(settings);
  for (const site of ['https://lightning.lk', 'https://www.lightning.lk.', 'http://staging.example.test',
    'https://staging.example.test/checkout', 'https://user@staging.example.test']) {
    assert.equal(payHereConfig({ ...env, PAYHERE_SITE_URL: site }), null);
  }
  assert.equal(payHereConfig({ ...env, PAYHERE_MODE: 'live' }), null);
  assert.equal(payHereConfig({ ...env, PAYHERE_MERCHANT_SECRET: '' }), null);
});

test('the hosted form carries the signed LKR amount and order-specific return URL without the secret', () => {
  const form = payHereForm(settings, {
    attempt_id: attempt, order_code: 'LTG-1001', total_lkr: 3500,
    name: 'Test Buyer', phone: '0770000000', email: 'buyer@example.test', address: 'Test address', city: 'Colombo'
  });
  assert.equal(form.action, 'https://sandbox.payhere.lk/pay/checkout');
  assert.equal(form.fields.hash, md5('123456' + attempt + '3500.00LKR' + md5(env.PAYHERE_MERCHANT_SECRET)));
  assert.equal(form.fields.notify_url, 'https://staging.example.test/api/payhere-notify');
  assert.equal(new URL(form.fields.return_url).searchParams.get('order'), 'LTG-1001');
  assert.equal(new URL(form.fields.cancel_url).searchParams.get('order'), 'LTG-1001');
  assert(!JSON.stringify(form).includes(env.PAYHERE_MERCHANT_SECRET));
});

test('callback rejects tampering, duplicates and missing payment IDs for successful transactions', () => {
  assert.deepEqual(verifyPayHereNotification(settings, callback()), {
    p_attempt: attempt, p_payment_id: 'TEST-123', p_amount: '3500.00', p_status: '2'
  });
  for (const [field, value] of [
    ['payhere_amount', '1.00'], ['payhere_currency', 'USD'], ['status_code', '-2'],
    ['merchant_id', '654321'], ['order_id', 'invalid'], ['md5sig', 'wrong'], ['payment_id', '']
  ]) {
    const fields = callback();
    fields.set(field, value);
    assert.equal(verifyPayHereNotification(settings, fields), null, field);
  }
  const fields = callback();
  fields.append('payhere_amount', '3500.00');
  assert.equal(verifyPayHereNotification(settings, fields), null);
  const cancellation = callback('-1');
  cancellation.delete('payment_id');
  assert.equal(verifyPayHereNotification(settings, cancellation).p_status, '-1');
});
