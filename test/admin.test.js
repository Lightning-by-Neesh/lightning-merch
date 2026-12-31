import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import orders from '../api/admin/orders.js';
import { safeCell } from '../lib/sheets.js';

test('spreadsheet export handles multiline and leading whitespace',()=>{
  for (const input of ['\ntext',' =text','+text','-text','@text','\ttext','\rtext']) assert.equal(safeCell(input), "'"+input);
  assert.equal(safeCell(3500),3500);
});

test('admin safeguards and payment reconciliation with simulated services',async t=>{
  Object.assign(globalThis.process.env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock',SUPABASE_ANON_KEY:'mock',ADMIN_ALLOWED_EMAILS:'staff@example.com',ONEPAY_CREDENTIALS:'{"appId":"demo","token":"demo"}',GOOGLE_SHEET_ID:''});
  let row={id:1,request_id:globalThis.crypto.randomUUID(),order_code:'LTG-1100',version:1,payment_status:'pending_payment',payment_reference:'mockpayment',payment_method:'onepay',total_lkr:3500,items:[]};
  let paid=false,writes=0;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const u=new globalThis.URL(url.url||url);
    if(u.pathname==='/auth/v1/user')return globalThis.Response.json({email:'staff@example.com',id:'mock'});
    if(u.pathname==='/v3/transaction/status/')return globalThis.Response.json({data:{status:paid,currency:'LKR',amount:3500,ipg_transaction_id:'mockpayment'}});
    assert.equal(u.pathname,'/rest/v1/orders');
    if(opts.method==='PATCH'){writes++;row={...row,...JSON.parse(opts.body)}}
    return globalThis.Response.json([row]);
  });
  async function call(method,body={},cookie='__Secure-ltg_access=mock'){
    const req=Object.assign(Readable.from([globalThis.Buffer.from(JSON.stringify({orderCode:row.order_code,...body}))]),{method,url:'/api/admin/orders',headers:{host:'site.invalid',origin:'https://site.invalid','content-type':'application/json',cookie}});
    const res={setHeader(){},status(n){this.code=n;return this},json(body){this.body=body},end(){}};
    await orders(req,res);
    return res;
  }
  assert.equal((await call('GET',{},'')).code,401);
  assert.equal((await call('GET')).body.sheetsEnabled,false);
  for(const change of [{payment_status:'paid'},{payment_reference:'other'},{whatsapp_sent:true},{fulfillment_status:'packed'},{fulfillment_status:'dispatched'}]){
    assert.equal((await call('PATCH',{expectedVersion:1,...change})).code,409);
  }
  const online=row;
  for(const status of ['pending_payment','paid']){
    row={...online,payment_method:'whatsapp_bank_transfer',payment_status:status,
      payment_reference:status==='paid'?'old-reference':'',whatsapp_sent_at:status==='paid'?'2026-01-01':null};
    const before={...row};
    for(const change of [{payment_status:'paid'},{payment_reference:''},{whatsapp_sent:true},{whatsapp_sent:false}]){
      assert.equal((await call('PATCH',{expectedVersion:1,...change})).code,409);
    }
    assert.deepEqual((await call('GET')).body.orders[0],before);
    assert.equal(writes,0);
  }
  row=online;
  for(const confirmed of [false,true,true]){
    paid=confirmed;
    const response=await call('POST',{action:'reconcile'});
    assert.equal(response.body.status,paid?'paid':'pending_payment');
    assert.equal(writes,Number(paid));
    assert.equal(response.body.requestId,undefined);
  }
});

import { ordersForView } from '../web/order-view.js';

test('customer view is reversible and new payments stay visible',()=>{
  const original=[1025,1027,1043,1057,1058,1063,1066,1067].map(id=>({
    order_code:'LTG-'+id,payment_status:[1027,1043,1063].includes(id)?'paid':'pending_payment'
  }));
  assert.deepEqual(ordersForView(original,false).map(o=>o.order_code),['LTG-1027','LTG-1043','LTG-1058','LTG-1063','LTG-1067']);
  assert.equal(ordersForView(original,true),original);
  assert.equal(original.length,8);
  assert.equal(ordersForView([{order_code:'LTG-1066',payment_status:'paid'}],false).length,1);
});
