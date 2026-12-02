import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { syncOrdersToSheet } from '../../lib/sheets.js';
export default async function handler(req, res) {
  try {
    if (!await requireAdmin(req, res)) return;
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST.' }); }
    if (!process.env.GOOGLE_SHEET_ID || !process.env.GOOGLE_SHEETS_PRIVATE_KEY || !process.env.GOOGLE_SHEETS_CLIENT_EMAIL) return res.status(200).json({ skipped: true });
    const db = serviceClient();
    let synced = 0;
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db.from('orders').select('*').order('id').range(offset, offset + 499);
      if (error) throw error;
      await syncOrdersToSheet(data);
      synced += data.length;
      if (data.length < 500) break;
    }
    return res.status(200).json({ synced });
  } catch { return res.status(502).json({ error: 'Sheet sync failed. Orders remain saved. Retry sync.' }); }
}

export const config = { api: { bodyParser: false } };
