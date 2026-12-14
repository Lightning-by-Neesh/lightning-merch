const requestKey = 'lightning-merch-checkout-v1';
let memoryRequest = null;
let storageAvailable = true;
let memoryCart = [];
export const cartKey = 'lightning-merch-cart-v1';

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


const receiptKey = 'lightning-merch-receipt-v1';
const receiptHistoryKey = 'lightning-merch-receipt-history';

function receiptHistory(storage) {
  try {
    const saved = JSON.parse(storage.getItem(receiptHistoryKey));
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}

function receiptStores(action) {
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      const result = action(window[name]);
      if (result) return result;
    } catch { /* Storage availability varies across browser sessions. */ }
  }
  return null;
}

export function saveReceipt(order, accessToken) {
  const { orderCode, items, totalLkr, paymentMethod, paymentStatus, createdAt } = order;
  const lines = items.map(({ slug, name, size, quantity, lineTotalLkr }) => ({ slug, name, size, quantity, lineTotalLkr }));
  const value = { orderCode, items: lines, totalLkr, paymentMethod, paymentStatus, createdAt, accessToken };
  // Preserve the order opened in each tab, as another tab may place a newer order.
  receiptStores(storage => {
    storage.setItem(receiptKey, JSON.stringify(value));
    const history = receiptHistory(storage).filter(saved => saved?.orderCode !== orderCode);
    storage.setItem(receiptHistoryKey, JSON.stringify([value, ...history].slice(0, 10)));
  });
}

export function clearReceipt() {
  receiptStores(storage => { storage.removeItem(receiptKey); });
}

export function readReceipt() {
  const requested = new URLSearchParams(location.search).get('order');
  if (requested !== null && !/^LTG-\d+$/.test(requested)) return null;
  return receiptStores(storage => {
    const latest = JSON.parse(storage.getItem(receiptKey));
    const order = !requested || latest?.orderCode === requested ? latest
      : receiptHistory(storage).find(saved => saved?.orderCode === requested);
    return order && /^LTG-\d+$/.test(order.orderCode) && Array.isArray(order.items) &&
      Number.isSafeInteger(order.totalLkr) && order.totalLkr > 0 ? { order, accessToken: order.accessToken } : null;
  });
}
