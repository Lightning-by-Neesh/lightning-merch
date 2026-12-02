const requestKey = 'lightning-merch-checkout-v1';
export const cartKey = 'lightning-merch-cart-v1';

function snapshot(cart) {
  return JSON.stringify(cart.map(({ id, size, qty }) => [id, size, qty])
    .sort(([leftId, leftSize], [rightId, rightSize]) => leftId - rightId || leftSize.localeCompare(rightSize)));
}

function pendingRequest() {
  try {
    return JSON.parse(localStorage.getItem(requestKey));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function saveRequest(cartSnapshot) {
  const request = { snapshot: cartSnapshot, id: crypto.randomUUID() };
  localStorage.setItem(requestKey, JSON.stringify(request));
  return request;
}

export function saveCart(cart) {
  localStorage.setItem(cartKey, JSON.stringify(cart));
  const request = pendingRequest();
  if (request && request.snapshot !== snapshot(cart)) saveRequest(snapshot(cart));
}

export async function reserveRequest(cart, readCart) {
  const reserve = () => {
    const cartSnapshot = snapshot(cart);
    if (snapshot(readCart()) !== cartSnapshot) {
      throw new Error('Your cart changed or could not be saved. Review it and try again.');
    }
    const request = pendingRequest();
    return request?.snapshot === cartSnapshot && typeof request.id === 'string'
      ? request : saveRequest(cartSnapshot);
  };
  return navigator.locks ? navigator.locks.request(requestKey, reserve) : reserve();
}

export function finishRequest(request, readCart) {
  const currentCart = readCart();
  if (pendingRequest()?.id !== request.id) return currentCart;
  const matches = snapshot(currentCart) === request.snapshot;
  if (matches) localStorage.removeItem(cartKey);
  localStorage.removeItem(requestKey);
  return matches ? [] : currentCart;
}
