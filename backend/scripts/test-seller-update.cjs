// Exercise the compiled routes with local fakes only.
const assert=require('node:assert/strict');
const stub=(name,exports)=>{const path=require.resolve('../dist/'+name);require.cache[path]={exports,loaded:true}};
const jobs=[],sent=[];
let readyAt=null,verifiedAt=null,status='confirmed',sandbox=false;
const item=()=>({vendorId:'s',vendor:{name:'Shop',phone:'08022222222'},status});
const order=()=>({id:'x',buyerId:'b',paymentStatus:'paid',sandbox,live:!sandbox,buyer:{phone:'08011111111',email:'b@example.test'},items:[item()],vendorFulfillments:[{vendorId:'s',readyAt,verifiedAt}],vendorPickupSelections:[{label:'Library'}]});
const tx={order:{findUnique:async()=>order()},orderVendorFulfillment:{
 updateMany:async()=>{if(readyAt)return {count:0};readyAt=new Date();return {count:1}},
 findUnique:async()=>({readyAt})},notification:{create:async()=>{}},
 buyerOrderMail:{createMany:async({data})=>jobs.push(...data.map(j=>({...j,attempts:0,id:String(jobs.length),status:'queued',createdAt:new Date()}))),
 findMany:async()=>jobs.filter(j=>j.status==='queued').map(j=>({...j})),
 updateMany:async({where,data})=>{let j=jobs[where.id];if(j.attempts!==where.attempts)return {count:0};Object.assign(j,data);return {count:1}},
 update:async({where,data})=>Object.assign(jobs[where.id],data)}};
stub('lib/prisma',{prisma:{...tx,$transaction:fn=>fn(tx)}});
stub('services/mode',{mode:()=>'live'});
stub('services/fulfillmentCode.service',{decryptFulfillmentCode:()=>'private'});
for(const m of ['services/liveFunds','services/testOrders','services/orderFunds.service','controllers/orderCreation.controller'])stub(m,{});
Object.assign(process.env,{RESEND_API_KEY:'fake',ORDER_MAIL_FROM:'from@example.test',ORDER_MAIL_TEST_TO:'test@example.test',BUYER_MAIL_ORIGIN:'https://example.test'});
global.fetch=async(url,opt)=>{sent.push(JSON.parse(opt.body));return {ok:true,json:async()=>({id:'mock'})}};
const {sendBuyerMail}=require('../dist/services/buyerOrderMail');
const {markOrderReady}=require('../dist/controllers/orderReady.controller');
const {getBuyerFulfillmentCodes}=require('../dist/controllers/order.controller');
const invoke=async(fn,id)=>{let body;await fn({user:{id},params:{id:'x'}},{status(){return this},set(){return this},json(b){body=b}});return body};
(async()=>{
 await tx.buyerOrderMail.createMany({data:[{orderId:'x',sellerId:'s',event:'confirmed'}]});
 await sendBuyerMail();
 assert.equal(sent.length,1);assert(!sent[0].text.includes('080222'));
 assert.equal((await invoke(getBuyerFulfillmentCodes,'b')).portions[0].sellerPhone,null);
 const out=await invoke(markOrderReady,'s');assert.equal(out.phone,'08011111111');
 await invoke(markOrderReady,'s');await sendBuyerMail();
 assert.equal(sent.length,2);assert.match(sent[1].text,/08022222222/);
 assert(!sent[1].text.includes('private'));assert.equal(sent[1].to[0],'b@example.test');
 assert.equal((await invoke(getBuyerFulfillmentCodes,'b')).portions[0].sellerPhone,'08022222222');
 assert.equal((await invoke(getBuyerFulfillmentCodes,'stranger')).success,false);
 verifiedAt=new Date();status='completed';
 assert.equal((await invoke(getBuyerFulfillmentCodes,'b')).portions[0].sellerPhone,null);
 assert.equal((await invoke(markOrderReady,'s')).success,false);
 sandbox=true;verifiedAt=null;readyAt=null;status='confirmed';
 await invoke(markOrderReady,'s');await sendBuyerMail();
 assert.equal(sent[2].to[0],'test@example.test');assert(!sent[2].text.includes('080222'));
 console.log('PASS confirmation, ready, repeated tap, contact visibility, handoff, sandbox routing');
})().catch(e=>{console.error(e);process.exitCode=1});
