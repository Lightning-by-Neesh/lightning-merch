export const sandbox = location.pathname.replace(/\/+$/, '') === '/sandbox';
export const paymentTest = location.pathname === '/payment-test';
const prefix = paymentTest ? 'payment-test-' : sandbox ? 'test-' : '';
const requestKey = prefix + 'lightning-merch-checkout-v1';
let memoryRequest = null;
let storageAvailable = true;
let memoryCart = [];
export const cartKey = prefix + 'lightning-merch-cart-v1';

function snapshot(cart) {
  return JSON.stringify(cart.map(({ id, size, qty }) => [id, size, qty])
    .sort(([leftId, leftSize], [rightId, rightSize]) => leftId - rightId || leftSize.localeCompare(rightSize)));
}

function pendingRequest() {
  try {
    return JSON.parse(localStorage.getItem(requestKey)) || memoryRequest;
  } catch {
    storageAvailable = false;
    return memoryRequest;
  }
}

function saveRequest(cartSnapshot) {
  const request = { snapshot: cartSnapshot, id: crypto.randomUUID() };
  memoryRequest = request;
  try { localStorage.setItem(requestKey, JSON.stringify(request)); } catch { storageAvailable = false; }
  return request;
}

export function saveCart(cart) {
  memoryCart = cart;
  try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch { storageAvailable = false; }
  const request = pendingRequest();
  if (request && request.snapshot !== snapshot(cart)) saveRequest(snapshot(cart));
}

export async function reserveRequest(cart, readCart) {
  const reserve = () => {
    const cartSnapshot = snapshot(cart);
    pendingRequest();
    if (storageAvailable && snapshot(readCart()) !== cartSnapshot) {
      throw new Error('Your cart changed or could not be saved. Review it and try again.');
    }
    const request = pendingRequest();
    return request?.snapshot === cartSnapshot && typeof request.id === 'string'
      ? request : saveRequest(cartSnapshot);
  };
  return navigator.locks ? navigator.locks.request(requestKey, reserve) : reserve();
}

export function finishRequest(request, readCart) {
  const currentCart = storageAvailable ? readCart() : memoryCart;
  if (pendingRequest()?.id !== request.id) return currentCart;
  const matches = snapshot(currentCart) === request.snapshot;
  try {
    if (matches) localStorage.removeItem(cartKey);
    localStorage.removeItem(requestKey);
  } catch { storageAvailable = false; }
  memoryRequest = null;
  if (matches) memoryCart = [];
  return matches ? [] : currentCart;
}


const receiptKey = prefix + 'lightning-merch-receipt-v1';

function receiptStores(action) {
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      const result = action(window[name]);
      if (result) return result;
    } catch { /* Storage availability varies across browser sessions. */ }
  }
  return null;
}

export function saveReceipt(order) {
  const { orderCode, items, totalLkr, paymentMethod, paymentStatus, createdAt } = order;
  const lines = items.map(({ slug, name, size, quantity, lineTotalLkr }) => ({ slug, name, size, quantity, lineTotalLkr }));
  const value = JSON.stringify({ requestId: order.requestId, orderCode, items: lines, totalLkr, paymentMethod, paymentStatus, createdAt });
  // Mirror the receipt so it can survive the loss of a tab session.
  receiptStores(storage => { storage.setItem(receiptKey, value); storage.setItem(receiptKey + orderCode, value); });
}

export function clearReceipt() {
  receiptStores(storage => { storage.removeItem(receiptKey); });
}

export function readReceipt() {
  return receiptStores(storage => {
    const code = new URLSearchParams(location.search).get('receipt');
    const key = /^LTG-\d+$/.test(code) ? receiptKey + code : receiptKey;
    const order = JSON.parse(storage.getItem(key));
    return order && /^LTG-\d+$/.test(order.orderCode) && Array.isArray(order.items) && order.items.length > 0 &&
      order.items.every(item => typeof item?.name === 'string' && typeof item.size === 'string' && Number.isSafeInteger(item.quantity) && Number.isSafeInteger(item.lineTotalLkr)) &&
      Number.isSafeInteger(order.totalLkr) && order.totalLkr > 0 ? { order } : null;
  });
}
