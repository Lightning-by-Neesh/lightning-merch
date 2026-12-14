import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import test from 'node:test';
import orders, { createOrder } from '../api/orders.js';
import payHere from '../api/payhere.js';
import notify from '../api/payhere-notify.js';

function response() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
    end() { return this; }
  };
}

const buyer = {
  requestId: randomUUID(), customerName: 'Test Buyer', phone: '0770000000',
  email: 'buyer@example.test', residentialAddress: 'Test billing address', city: 'Colombo',
  consentGiven: true, items: [{ slug: 'tee', size: 'M', quantity: 2, unitPriceLkr: 1 }]
};

test('validation and totals come from the server catalog', async () => {
  const saved = await createOrder({
    async rpc(name, payload) {
      assert.equal(name, 'create_payhere_order');
      assert.equal(payload.p_total_lkr, 7000);
      assert.equal(payload.p_city, 'Colombo');
      assert.equal(payload.p_items[0].unitPriceLkr, 3500);
      return { data: {
        order_code: 'LTG-1001', total_lkr: 7000, items: payload.p_items,
        payment_status: 'pending_payment', payment_method: 'payhere'
      } };
    }
  }, buyer);
  assert.equal(saved.status, 201);
  assert.equal(saved.summary.paymentStatus, 'pending_payment');

  const unused = { rpc() { assert.fail('Invalid order reached the database'); } };
  await assert.rejects(createOrder(unused, { ...buyer, consentGiven: false }), /consent/);
  await assert.rejects(createOrder(unused, { ...buyer, items: [buyer.items[0], buyer.items[0]] }), /one line/);
  await assert.rejects(createOrder(unused, { ...buyer, city: '' }), /city/);
});

test('an unconfigured checkout reports unavailable without consuming customer details', async () => {
  const originalMode = process.env.PAYHERE_MODE;
  delete process.env.PAYHERE_MODE;
  try {
    const status = response();
    await orders({ method: 'GET', headers: { host: 'staging.example.test' } }, status);
    assert.deepEqual(status.body, { available: false });
    assert.equal(status.headers['cache-control'], 'no-store');
    const submit = response();
    await orders({
      method: 'POST', headers: {},
      [Symbol.asyncIterator]() { assert.fail('Checkout should not read a customer payload while unavailable'); }
    }, submit);
    assert.equal(submit.statusCode, 503);
  } finally {
    if (originalMode !== undefined) process.env.PAYHERE_MODE = originalMode;
  }
});

test('the return API requires a receipt token and the webhook rejects invalid requests', async () => {
  const status = response();
  await payHere({ method: 'GET', headers: {} }, status);
  assert.equal(status.statusCode, 401);
  assert.equal(status.headers['cache-control'], 'no-store');

  const webhook = response();
  await notify({ method: 'GET', headers: {} }, webhook);
  assert.equal(webhook.statusCode, 405);
  assert.equal(webhook.headers.allow, 'POST');

  const setup = {
    PAYHERE_MODE: 'sandbox', PAYHERE_SITE_URL: 'https://staging.example.test',
    PAYHERE_MERCHANT_ID: '123456', PAYHERE_MERCHANT_SECRET: 'local-test-secret'
  };
  const originals = Object.fromEntries(Object.keys(setup).map(key => [key, process.env[key]]));
  Object.assign(process.env, setup);
  try {
    const forged = Object.assign(Readable.from(['merchant_id=123456&status_code=2']), {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }
    });
    const reject = response();
    await notify(forged, reject);
    assert.equal(reject.statusCode, 400);

    const wrongOrigin = response();
    await payHere({ method: 'POST', headers: { authorization: 'Bearer ' + randomUUID(), origin: 'https://other.example.test' } }, wrongOrigin);
    assert.equal(wrongOrigin.statusCode, 403);
  } finally {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
