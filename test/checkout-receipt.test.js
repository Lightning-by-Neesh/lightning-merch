import assert from 'node:assert/strict';
import test from 'node:test';
import { readReceipt, saveReceipt } from '../web/checkout-session.js';

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}

test('gateway returns open the matching order even if another tab saved a new receipt', () => {
  const localStorage = storage();
  const firstTab = { localStorage, sessionStorage: storage() };
  const secondTab = { localStorage, sessionStorage: storage() };
  const receipt = orderCode => ({ orderCode, items: [], totalLkr: 3500, paymentMethod: 'payhere' });
  try {
    globalThis.window = firstTab;
    saveReceipt(receipt('LTG-1001'), 'first-order-token');
    globalThis.window = secondTab;
    saveReceipt(receipt('LTG-1002'), 'second-order-token');
    globalThis.window = { localStorage, sessionStorage: storage() };
    globalThis.location = { search: '?payment=returned&order=LTG-1001' };
    assert.equal(readReceipt().order.orderCode, 'LTG-1001');
    assert.equal(readReceipt().accessToken, 'first-order-token');

    globalThis.location.search = '?payment=cancelled&order=LTG-1002';
    assert.equal(readReceipt().accessToken, 'second-order-token');
    globalThis.location.search = '?payment=returned&order=LTG-9999';
    assert.equal(readReceipt(), null);
  } finally {
    delete globalThis.window;
    delete globalThis.location;
  }
});
