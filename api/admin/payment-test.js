import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { insertOrder, validateBuyer } from '../orders.js';

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    if (!await requireAdmin(req, res)) return;
    const order = validateBuyer(req.body);
    order.items = [{
      slug: 'payment-test', name: 'Live payment test – do not fulfill',
      size: 'N/A', quantity: 1, unitPriceLkr: 50, lineTotalLkr: 50
    }];
    const {status, summary} = await insertOrder(serviceClient(), order);
    return res.status(status).json(summary);
  } catch (error) {
    if ([400, 409].includes(error.status)) return res.status(error.status).json({error: error.message});
    return res.status(503).json({error: 'Could not create test order.'});
  }
}
