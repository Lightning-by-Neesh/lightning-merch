import { read, reconcile } from '../lib/sandbox.js';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const id = req.body?.transaction_id;
  if (req.method !== 'POST' || typeof id !== 'string' || !/^[\w-]{6,120}$/.test(id)) return res.status(400).end();
  try {
    const record = await read('transactions/' + id);
    if (!record) return res.status(404).end();
    const order = await read('orders/' + record.key);
    if (order?.payment_reference !== id) return res.status(409).end();
    await reconcile(order);
    return res.status(200).json({received:true});
  } catch { return res.status(503).end(); }
}
