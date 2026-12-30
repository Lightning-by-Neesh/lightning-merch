import test from 'node:test';
import assert from 'node:assert/strict';
import { validEmail } from '../lib/contact.js';
import { paymentPhone } from '../lib/phone.js';
import { validateOrder, insertOrder } from '../api/orders.js';
import { products } from '../lib/catalog.js';
import { createOnePaySession, verifyOnePayPayment } from '../lib/onepay.js';

const buyer = {requestId:'e43f9c1b-8b38-4252-b65c-996e7fc4e345', customerName:'Test Customer',
  email:'buyer+test@example.com',phone:'771234567',residentialAddress:'Test address', consentGiven:true,
  items:[{slug:'tank',size:'M',quantity:1}]};
for (const address of ['a..b@example.com','.a@example.com','a.@example.com','x@example','x@-domain.lk','a@b..lk','a@x.1','a@x.lk@x.lk','a'.repeat(65)+'@example.com']) {
  test('reject '+address,()=>assert.equal(validEmail(address),false));
}
for (const address of ["o'neil@uni.edu.lk",buyer.email,'First.Last@Example.COM']) {
  test('accept '+address,()=>assert.equal(validEmail(address),true));
}
for (const phone of ['+94 (0)77 123 4567','0771234567','771234567','0094771234567','94771234567']) {
  test('normalize '+phone,()=>assert.equal(paymentPhone(phone),'+94771234567'));
}
for (const patch of [{phone:'+9477'},{phone:'077123456'},{phone:'+947712345678'},{customerName:'   '},{customerName:'123'},{consentGiven:false},{items:[]},{items:[...buyer.items,...buyer.items]},{items:[{...buyer.items[0],quantity:21}]}]) {
  test('reject invalid '+JSON.stringify(patch),()=>assert.throws(()=>validateOrder({...buyer,...patch})));
}
test('catalog determines price',()=>assert.equal(validateOrder({...buyer,items:[{...buyer.items[0],lineTotalLkr:1}]}).items[0].lineTotalLkr,products[0].priceLkr));
const order={customer_name:'Test User',phone:buyer.phone,email:buyer.email,total_lkr:3500,order_code:'LTG-1234'};
const creds={appId:'demo',token:'demo',salt:'demo'};
test('hosted checkout request',async()=>{
  const result=await createOnePaySession(order,creds,'https://www.lightning.lk/',async (_,opts)=>{
    const data=JSON.parse(opts.body);
    assert.equal(data.customer_phone_number,'+94771234567');
    assert.equal(data.amount,'3500.00');
    assert.equal(data.customer_email,buyer.email);
    return globalThis.Response.json({onepay_transaction_id:'example',redirect_url:'https://gateway.onepay.lk/'});
  });
  assert.equal(result.transactionId,'example');
});
for (const patch of [{},{amount:100},{status:false},{currency:'USD'},{ipg_transaction_id:'different'}]) {
  test('verify payment '+JSON.stringify(patch),async()=>assert.equal(await verifyOnePayPayment(order,'example',creds,async()=>globalThis.Response.json({data:{amount:3500,status:true,currency:'LKR',ipg_transaction_id:'example',...patch}})),!Object.keys(patch).length));
}

function replayFixture(patch = {}) {
  let row = { ...validateOrder(buyer), order_code:'LTG-1234', payment_reference:'', payment_status:'pending_payment',
    fulfillment_status:'new', updated_by:'OnePay', version:3, customer_name:buyer.customerName,
    residential_address:buyer.residentialAddress, ...patch };
  const db = {
    rpc: async () => ({error:{code:'23505'}}),
    from() {
      const filters = [];
      let values;
      return {
        select(){return this},
        eq(k,v){if(k !== 'request_id') filters.push([k,v]);return this},
        update(changes){values=changes;return this},
        async maybeSingle(){
          if (filters.some(([k,v])=>row[k]!==v)) return {data:null};
          row={...row,...values};
          return {data:row};
        }
      };
    }
  };
  return {read:()=>row, submit:changes=>insertOrder(db,validateOrder({...buyer,...changes}))};
}
for(const editor of ['', 'OnePay', 'Checkout contact correction']){
  test('return and edit address and email after '+(editor||'reservation'),async()=>{
    const f=replayFixture({updated_by:editor});
    const edits={residentialAddress:'Changed address',email:'updated@example.com'};
    const result=await f.submit(edits);
    assert.equal(result.summary.version,4);
    assert.equal(f.read().residential_address,edits.residentialAddress);
    assert.equal(f.read().email,edits.email);
    assert.equal((await f.submit(edits)).summary.version,4);
  });
}
for(const patch of [{payment_reference:'issued'},{payment_status:'paid'},{fulfillment_status:'cancelled'}]){
  test('redirect to status without edits '+JSON.stringify(patch),async()=>{
    const f=replayFixture(patch);
    assert.equal((await f.submit({customerName:'Another Person'})).summary.reviewPayment,true);
    assert.equal(f.read().version,3);
  });
}
test('two conflicting edits only commit once',async()=>{
  const f=replayFixture();
  const results=await Promise.allSettled(['One','Two'].map(customerName=>f.submit({customerName})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(f.read().version,4);
});
test('active payment start blocks edits',async()=>{
  const f=replayFixture({updated_by:'OnePay starting',updated_at:new Date().toISOString()});
  await assert.rejects(f.submit({customerName:'Other Buyer'}),e=>e.status===409);
});
test('stale checkout needs fresh pricing',async()=>{
  const f=replayFixture({items:[{...buyer.items[0],lineTotalLkr:1}]});
  assert.equal((await f.submit({})).summary.refreshCart,true);
});

for (const method of ['whatsapp_bank_transfer', 'onepay']) {
  test('fresh checkout before gateway opens with database default ' + method, async () => {
    const order = validateOrder(buyer);
    const filters = {};
    let writes = 0;
    const db = {
      rpc: async () => ({data:{order_code:'LTG-1234',payment_method:method,payment_status:'pending_payment'}}),
      from(name){assert.equal(name,'orders');return this},
      update(value){assert.deepEqual(value,{payment_method:'onepay'});writes++;return this},
      eq(key,value){filters[key]=value;return this},
      is(key,value){filters[key]=value;return {}}
    };
    const result = await insertOrder(db,order);
    assert.equal(result.status,201);
    assert.equal(result.summary.paymentMethod,'onepay');
    assert.equal(writes,Number(method!=='onepay'));
    if(writes) assert.deepEqual(filters,{request_id:order.requestId,order_code:'LTG-1234',version:1,
      payment_method:method,payment_status:'pending_payment',payment_reference:'',whatsapp_sent_at:null});
  });
}
