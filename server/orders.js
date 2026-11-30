import { invalid, textField } from './catalog.js';
import { transaction } from './db.js';

const orderSql = `
  SELECT o.id, o.customer, o.email, o.fulfillment, o.status, o.created_at AS "createdAt",
    jsonb_agg(jsonb_build_object('name', i.name, 'size', i.size, 'quantity', i.quantity,
      'unitPrice', i.unit_price) ORDER BY i.variant_id) AS items
  FROM orders o JOIN order_items i ON i.order_id = o.id
`;

export function orderRoutes(app, pool) {
  app.get('/api/admin/orders', async (request, response) => {
    const before = request.query.before === undefined ? 2147483647 : Number(request.query.before);
    if (!Number.isInteger(before) || before <= 0 || before > 2147483647) throw invalid('Invalid page.');
    response.json((await pool.query(orderSql + ' WHERE o.id < $1 GROUP BY o.id ORDER BY o.id DESC LIMIT 50', [before])).rows);
  });

  app.post('/api/admin/orders', async (request, response) => {
    const { requestId, items } = request.body || {};
    if (typeof requestId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId) ||
        !Array.isArray(items) || !items.length || items.length > 50) throw invalid('Provide a valid order and at least one item.');
    const lines = new Map();
    for (const item of items) {
      const { variantId, quantity } = item || {};
      if (!Number.isInteger(variantId) || variantId < 1 || variantId > 2147483647 ||
          !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || lines.has(variantId)) {
        throw invalid('Use each size once with a quantity from 1 to 99.');
      }
      lines.set(variantId, quantity);
    }
    const customer = textField(request.body.customer, 120, 'customer name');
    const email = textField(request.body.email, 254, 'email', false);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Enter a valid email.');
    const fulfillment = textField(request.body.fulfillment, 1500, 'fulfillment notes', false);
    const order = await transaction(pool, async db => {
      const { rows: [inserted] } = await db.query(`
        INSERT INTO orders (request_id, customer, email, fulfillment) VALUES ($1,$2,$3,$4)
        ON CONFLICT (request_id) DO NOTHING RETURNING id
      `, [requestId, customer, email, fulfillment]);
      if (inserted) {
        const ids = [...lines.keys()];
        await db.query(`
          SELECT p.id FROM products p
          WHERE p.id IN (SELECT product_id FROM variants WHERE id = ANY($1::int[]))
          ORDER BY p.id FOR UPDATE
        `, [ids]);
        const { rows: variants } = await db.query(`
          SELECT v.id, v.size, v.stock, v.product_id, p.name, COALESCE(v.sale_price, v.price) AS price
          FROM variants v JOIN products p ON p.id = v.product_id
          WHERE v.id = ANY($1::int[]) AND v.active AND p.active
        `, [ids]);
        if (variants.length !== lines.size) throw invalid('An item is unavailable.', 409);
        for (const variant of variants) {
          const quantity = lines.get(variant.id);
          if (variant.price === null || variant.stock === null || variant.stock < quantity) {
            throw invalid(`Check price and stock for ${variant.name} / ${variant.size}.`, 409);
          }
          await db.query('UPDATE variants SET stock=stock-$1 WHERE id=$2', [quantity, variant.id]);
          await db.query('INSERT INTO order_items VALUES ($1,$2,$3,$4,$5,$6)',
            [inserted.id, variant.id, variant.name, variant.size, quantity, variant.price]);
        }
        await db.query('UPDATE products SET revision=revision+1 WHERE id=ANY($1::int[])', [variants.map(v => v.product_id)]);
      }
      return (await db.query(orderSql + ' WHERE o.request_id=$1 GROUP BY o.id', [requestId])).rows[0];
    });
    response.status(201).json(order);
  });

  app.patch('/api/admin/orders/:id', async (request, response) => {
    const id = Number(request.params.id);
    const status = request.body?.status;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647 ||
        !['packed', 'dispatched', 'cancelled'].includes(status)) throw invalid('Invalid order or status.');
    const result = await transaction(pool, async db => {
      const { rows: [order] } = await db.query('SELECT status FROM orders WHERE id=$1 FOR UPDATE', [id]);
      if (!order) throw invalid('Order not found.', 404);
      if (order.status === status) return { status };
      const next = { new: ['packed', 'cancelled'], packed: ['dispatched', 'cancelled'] };
      if (!next[order.status]?.includes(status)) throw invalid('This status change is unavailable.', 409);
      if (status === 'cancelled') {
        const { rows } = await db.query(`
          SELECT p.id FROM products p WHERE p.id IN (
            SELECT v.product_id FROM variants v JOIN order_items i ON i.variant_id=v.id WHERE i.order_id=$1
          ) ORDER BY p.id FOR UPDATE
        `, [id]);
        await db.query(`
          UPDATE variants v SET stock=COALESCE(v.stock,0)+i.quantity
          FROM order_items i WHERE i.variant_id=v.id AND i.order_id=$1
        `, [id]);
        await db.query('UPDATE products SET revision=revision+1 WHERE id=ANY($1::int[])', [rows.map(row => row.id)]);
      }
      await db.query('UPDATE orders SET status=$1 WHERE id=$2', [status, id]);
      return { status };
    });
    response.json(result);
  });
}
