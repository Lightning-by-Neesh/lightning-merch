import test from 'node:test';
import assert from 'node:assert/strict';
import { validEmail } from '../lib/contact.js';
import { paymentPhone } from '../lib/phone.js';
import { validateOrder } from '../api/orders.js';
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
