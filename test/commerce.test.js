import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';

const databaseUrl = process.env.TEST_DATABASE_URL;

test('staff edits and discounts flow through to stock-safe manual orders', { skip: !databaseUrl, timeout: 30000 }, async t => {
  const port = process.env.TEST_PORT || 15490;
  const origin = 'http://localhost:' + port;
  const email = randomUUID() + '@example.test';
  const password = randomUUID();
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    PORT: String(port),
    APP_ORIGIN: origin,
    NODE_ENV: 'test',
    LIGHTNING_ADMIN_EMAIL: email,
    LIGHTNING_ADMIN_PASSWORD: password
  };
  execFileSync(process.execPath, ['server/create-admin.js'], { env });
  const server = spawn(process.execPath, ['server/index.js'], { env, stdio: 'inherit' });
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill();
      await once(server, 'exit');
    }
  });
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if ((await fetch(origin + '/api/health')).ok) {
        ready = true;
        break;
      }
    } catch { /* Retry while the test server starts. */ }
    await setTimeout(100);
  }
  assert.ok(ready, 'The test server started and reached PostgreSQL.');

  for (const path of ['/', '/admin', '/bolt.css', '/info/privacy.html']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path + ' is served.');
  }

  let cookie = '';
  async function call(path, { method = 'GET', body, sameOrigin = true } = {}, status = 200) {
    const response = await fetch(origin + '/api' + path, {
      method,
      headers: { Cookie: cookie, Origin: sameOrigin ? origin : 'http://example.test', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (status !== null) assert.equal(response.status, status, await response.clone().text());
    return response;
  }

  await call('/admin/products', {}, 401);
  await call('/session', { method: 'POST', body: { email, password }, sameOrigin: false }, 403);
  const session = await call('/session', { method: 'POST', body: { email, password } });
  const sessionCookie = session.headers.get('Set-Cookie');
  assert.match(sessionCookie, /HttpOnly.*SameSite=Strict/i);
  cookie = sessionCookie.split(';')[0];
  const available = (await (await call('/admin/products')).json()).find(product => product.slug === 'tee');
  assert.ok(available);
  const size = available.variants.find(variant => variant.size === 'M');
  size.price = 420000;
  size.salePrice = 350000;
  size.stock = 1;
  const saved = await (await call('/admin/products/' + available.id, { method: 'PUT', body: available })).json();
  const catalog = await (await call('/catalog')).json();
  const publicSize = catalog.find(product => product.slug === 'tee').variants.find(variant => variant.size === 'M');
  assert.deepEqual(publicSize, { size: 'M', price: 420000, salePrice: 350000, stock: 1 });

  const order = () => ({
    requestId: randomUUID(), customer: 'Local Test', email: '', fulfillment: '',
    items: [{ variantId: size.id, quantity: 1 }]
  });
  const orders = [order(), order()];
  const replies = await Promise.all(orders.map(body => call('/admin/orders', { method: 'POST', body }, null)));
  assert.deepEqual(replies.map(reply => reply.status).sort(), [201, 409]);
  const winner = replies.findIndex(reply => reply.status === 201);
  const purchased = await replies[winner].json();
  assert.equal(purchased.items[0].unitPrice, 350000);
  const retry = await (await call('/admin/orders', { method: 'POST', body: orders[winner] }, 201)).json();
  assert.equal(retry.id, purchased.id);
  await call('/admin/products/' + available.id, { method: 'PUT', body: saved }, 409);

  for (let attempt = 0; attempt < 2; attempt++) {
    await call('/admin/orders/' + purchased.id, { method: 'PATCH', body: { status: 'cancelled' } });
  }
  const restored = await (await call('/catalog')).json();
  assert.equal(restored.find(product => product.slug === 'tee').variants.find(variant => variant.size === 'M').stock, 1);
  await call('/admin/session', { method: 'DELETE' }, 204);
  await call('/admin/orders', {}, 401);
});
