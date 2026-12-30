import { serviceClient } from './admin-auth.js';
import { randomUUID } from 'node:crypto';
import { createSign } from 'node:crypto';

const headers = ['Order Code', 'Created At (SL Time)', 'Customer Name', 'Phone', 'Email', 'Residential Address', 'Items', 'Total (LKR)', 'Payment Status', 'Payment Reference', 'Fulfillment Status', 'Consent At', 'Payment Method'];
export const safeCell = value => typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(value) ? "'" + value : value;
export function sheetRow(order) {
  return [order.order_code, new Date(order.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' }), order.customer_name, order.phone, order.email, order.residential_address,
    order.items.map(item => item.quantity + 'x ' + item.name + ' (' + item.size + ')').join('; '), order.total_lkr, order.payment_status, order.payment_reference, order.fulfillment_status, order.consent_at, order.payment_method].map(safeCell);
}
async function writeOrders(orders) {
  const { GOOGLE_SHEETS_CLIENT_EMAIL: email, GOOGLE_SHEETS_PRIVATE_KEY: key, GOOGLE_SHEET_ID: id } = process.env;
  if (!email || !key || !id) return { skipped: true };
  const signal = AbortSignal.timeout(4000);
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const assertion = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const signature = createSign('RSA-SHA256').update(assertion).sign(key.replace(/\\n/g, '\n'), 'base64url');
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion + '.' + signature }) });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.access_token) throw Error('SHEETS_AUTH');
  const tab = "'" + (process.env.GOOGLE_SHEET_TAB || 'Orders').replace(/'/g, "''") + "'";
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id);
  const request = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, signal, headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!response.ok) throw Error('SHEETS_HTTP_' + response.status);
    return response.json();
  };
  const meta = await request('?fields=sheets.properties.title');
  if (!meta.sheets?.some(sheet => sheet.properties.title === (process.env.GOOGLE_SHEET_TAB || 'Orders'))) {
    await request(':batchUpdate', 'POST', { requests: [{ addSheet: { properties: { title: process.env.GOOGLE_SHEET_TAB || 'Orders' } } }] });
  }
  const current = await request('/values/' + encodeURIComponent(tab + '!A:M'));
  const rows = current.values || [];
  const positions = new Map(rows.slice(1).map((row, index) => [row[0], index + 2]));
  const data = [{ range: tab + '!A1:M1', values: [headers] }];
  const missing = [];
  for (const order of orders) {
    const row = sheetRow(order);
    const position = positions.get(order.order_code);
    if (position) data.push({ range: tab + '!A' + position + ':M' + position, values: [row] });
    else missing.push(row);
  }
  await request('/values:batchUpdate', 'POST', { valueInputOption: 'RAW', data });
  if (missing.length) await request('/values/' + encodeURIComponent(tab + '!A:M') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', 'POST', { values: missing });
  return { synced: orders.length };
}
export async function syncOrdersToSheet(orders) {
  if (!process.env.GOOGLE_SHEETS_CLIENT_EMAIL || !process.env.GOOGLE_SHEETS_PRIVATE_KEY || !process.env.GOOGLE_SHEET_ID) return { skipped: true };
  const db = serviceClient();
  const owner = randomUUID();
  // A reservation, redirect and confirmation can arrive during one sheet write.
  for (const delay of [0, 250, 500, 1000, 2000, 4000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const { data: locked, error } = await db.rpc('acquire_sheet_sync_lock', { p_owner: owner });
    if (error) throw error;
    if (locked) break;
    if (delay === 4000) throw Error('SHEETS_BUSY');
  }
  try {
    // Read current committed state after acquiring the shared writer lock.
    const codes = orders.map(order => order.order_code);
    const { data, error: readError } = codes.length
      ? await db.from('orders').select('*').in('order_code', codes).order('id')
      : { data: [], error: null };
    if (readError) throw readError;
    return await writeOrders(data);
  } finally {
    await db.from('sheet_sync_lock').delete().eq('owner', owner);
  }
}
export const syncOrderToSheet = order => syncOrdersToSheet([order]);
export function backgroundSync(promise) {
  return promise.catch(() => { console.error('SHEETS_SYNC_FAILED'); });
}
