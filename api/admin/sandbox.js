import { requireAdmin, serviceClient } from '../../lib/admin-auth.js';
import { bucket, storage, read, save, credentials, reconcile } from '../../lib/sandbox.js';
import { createOnePaySession } from '../../lib/onepay.js';
import { validateOrder } from '../orders.js';

export const config = { api: { bodyParser: false } };
export default async function handler(req,res) {
  try {
    if (!await requireAdmin(req,res)) return;
    const db = serviceClient();
    const {data:existing} = await db.storage.getBucket(bucket);
    if (!existing) {
      const {error} = await db.storage.createBucket(bucket,{public:false});
      if (error && !/already exists/i.test(error.message)) throw error;
    } else if (existing.public) throw Error('Private storage required');
    if (req.method === 'GET') {
      const {data,error} = await storage().list('orders',{limit:25,sortBy:{column:'created_at',order:'desc'}});
      if (error) throw error;
      const orders = await Promise.all(data.map(async file => {
        const {redirectUrl, ...order} = await read('orders/' + file.name);
        order.payment_status = await read('paid/' + order.payment_reference) ? 'paid' : 'pending_payment';
        return order;
      }));
      return res.json({orders,count:orders.length});
    }
    if (req.method !== 'POST') return res.status(405).end();
    const {requestId:key,action} = req.body;
    if (!/^[a-f0-9-]{36}$/i.test(key)) return res.status(400).end();
    const path = 'orders/' + key;
    let order = await read(path);
    if (action === 'status' && order) return res.json({
      status: await reconcile(order), method: 'onepay', orderCode: order.order_code,
      items: order.items, totalLkr: order.total_lkr
    });
    if (action === 'start' && order) {
      if (await read('paid/' + order.payment_reference)) return res.status(409).end();
      return res.json({redirectUrl:order.redirectUrl});
    }
    if (action) return res.status(404).end();
    const {items} = validateOrder(req.body);
    if (!order) {
      const code = 'LTG-' + parseInt(key.slice(0,10).replaceAll('-',''),16);
      order = {id:key,order_code:code,items,created_at:new Date().toISOString(),payment_method:'onepay',
        customer_name:'Sandbox Tester',email:'checkout-qa@example.invalid',phone:'+12025550147',
        residential_address:'Test only',fulfillment_status:'new',total_lkr:items.reduce((sum,item)=>sum+item.lineTotalLkr,0)};
      const session = await createOnePaySession(order,credentials(),'https://www.lightning.lk/sandbox?receipt='+code+'#order-confirmed');
      if (!/^[\w-]{6,120}$/.test(session.transactionId)) throw Error('Invalid transaction');
      await save('transactions/'+session.transactionId,{key});
      await save(path,{...order,payment_reference:session.transactionId,redirectUrl:session.redirectUrl});
      order = await read(path);
    }
    return res.json({orderCode:order.order_code,items:order.items,totalLkr:order.total_lkr,paymentStatus:'pending_payment',createdAt:order.created_at});
  } catch (err) {
    console.error('Sandbox checkout',err.name,err.statusCode,err.message?.startsWith('Gateway response') ? err.message : '');
    return res.status(503).json({error:'Sandbox checkout unavailable.'});
  }
}
