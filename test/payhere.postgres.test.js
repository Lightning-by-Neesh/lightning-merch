import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

const exec = promisify(execFile);
const { PAYHERE_TEST_PG_SOCKET: socket, PAYHERE_TEST_PG_DATABASE: database, PAYHERE_TEST_PG_PORT: port } = process.env;
const query = async sql => (await exec('psql', [
  '-XAtq', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-p', port || '5432',
  '-U', 'postgres', '-d', database, '-c', sql
])).stdout.trim();
const json = async sql => JSON.parse(await query('select ' + sql));
const start = id => json(`public.start_payhere_payment('${id}')`);
const status = id => json(`public.get_payhere_payment('${id}')`);
const notify = (id, payment, code, amount = 3500) => json(
  `public.record_payhere_notification('${id}', '${payment}', ${amount}, '${code}')`
);
const create = id => json(`public.create_payhere_order('${id}', 'Test Buyer', '0770000000',
  'buyer@example.test', 'Test address', true,
  '[{"slug":"tee","name":"Tee","size":"M","quantity":1,"unitPriceLkr":3500,"lineTotalLkr":3500}]', 3500, 'Colombo')`);

test('concurrent checkout and callback invariants in PostgreSQL', { skip: !socket }, async () => {
  assert(isAbsolute(socket) && /^payhere_test_\w+$/.test(database || ''), 'Use a local socket and a disposable payhere_test_ database');
  assert.equal(await query("select to_regclass('public.orders')"), '', 'Use a new empty database');
  await query(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$`);
  for (const file of ['supabase/schema.sql', ...readdirSync('supabase/migrations').sort().map(name => 'supabase/migrations/' + name)]) {
    await exec('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-p', port || '5432',
      '-U', 'postgres', '-d', database, '-f', file]);
  }
  await assert.rejects(query('set role anon; select public.payhere_checkout_ready()'), /permission denied/);

  const orderId = randomUUID();
  const others = await Promise.allSettled(Array.from({length: 8}, () => create(orderId)));
  assert.equal(others.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(others.filter(result => result.status === 'rejected' && /duplicate key/.test(result.reason.stderr)).length, 7);
  assert.equal(await query(`select count(*) from public.order_items i join public.orders o on o.id=i.order_id where request_id='${orderId}'`), '1');
  await assert.rejects(query(`update public.orders set fulfillment_status='packed' where request_id='${orderId}'`), /before fulfillment/);

  const attempts = await Promise.all(Array.from({length: 12}, () => start(orderId)));
  const [claimed] = attempts.filter(result => result.http === 200);
  assert(claimed);
  assert.equal(attempts.filter(result => result.http === 409).length, 11);
  assert.deepEqual(await status(orderId), { status: 'pending_payment', canPay: false });
  assert.equal((await notify(claimed.attempt_id, 'payment-1', '2', 1)).http, 400);
  await notify(claimed.attempt_id, '', '-1');
  assert.deepEqual(await status(orderId), { status: 'failed', canPay: true });

  const retry = await start(orderId);
  assert.equal(retry.http, 200);
  assert.notEqual(retry.attempt_id, claimed.attempt_id);
  await Promise.all([
    ...Array.from({length: 8}, () => notify(retry.attempt_id, 'payment-2', '2')),
    ...Array.from({length: 4}, () => notify(claimed.attempt_id, '', '-2'))
  ]);
  assert.deepEqual(await status(orderId), { status: 'paid', canPay: false });
  assert.equal(await query("select count(*) from public.order_audit_log where changes->'payment_status'->>'to'='paid'"), '1');
  await query(`update public.orders set fulfillment_status='packed' where request_id='${orderId}'`);

  const otherId = randomUUID();
  await create(otherId);
  const other = await start(otherId);
  assert.equal((await notify(other.attempt_id, 'payment-2', '2')).http, 409);
  assert.equal((await notify(retry.attempt_id, 'wrong-id', '-3')).http, 409);
  await notify(retry.attempt_id, 'payment-2', '-3');
  await notify(retry.attempt_id, 'payment-2', '2');
  assert.deepEqual(await status(orderId), { status: 'charged_back', canPay: false });
  assert.deepEqual(await status(otherId), { status: 'pending_payment', canPay: false });

  const cancelledId = randomUUID();
  await create(cancelledId);
  await query(`update public.orders set fulfillment_status='cancelled' where request_id='${cancelledId}'`);
  assert.equal((await start(cancelledId)).http, 409);
});
