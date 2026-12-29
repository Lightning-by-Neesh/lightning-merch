import { serviceClient } from './admin-auth.js';
import { verifyOnePayPayment } from './onepay.js';

export const bucket = 'lightning-onepay-sandbox';
export const storage = () => serviceClient().storage.from(bucket);
export function credentials() {
  const test = JSON.parse(process.env.ONEPAY_SANDBOX_CREDENTIALS);
  if (!test.appId || test.appId === JSON.parse(process.env.ONEPAY_CREDENTIALS).appId) throw Error('Invalid test app');
  return test;
}
export async function read(path) {
  const {data,error} = await storage().download(path);
  if (error) {
    if (['400','404'].includes(String(error.statusCode || error.status))) return null;
    throw error;
  }
  return JSON.parse(await data.text());
}
export async function save(path, value) {
  const {error} = await storage().upload(path, JSON.stringify(value), {contentType:'application/json', cacheControl:'0'});
  if (error && String(error.statusCode || error.status) !== '409') throw error;
}
export async function reconcile(order) {
  const id = order.payment_reference;
  if (await read('paid/' + id)) return 'paid';
  if (!await verifyOnePayPayment(order, id, credentials())) return 'pending_payment';
  await save('paid/' + id, {verifiedAt:new Date().toISOString()});
  return 'paid';
}
