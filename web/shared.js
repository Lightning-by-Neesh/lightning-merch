export const sizeList = ['XS', 'S', 'M', 'L', 'XL'];
const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' });
export const money = amount => currency.format(amount / 100);
export const currentPrice = variant => variant?.salePrice ?? variant?.price ?? null;

export async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw Object.assign(new Error(data?.error || 'Unable to connect. Try again.'), { status: response.status });
  }
  return data;
}
