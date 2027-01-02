import {Router} from "express";
import {randomUUID} from "node:crypto";
import {prisma as p} from "../lib/prisma";
import {prepare} from "../services/community";
import {requireAuth,type AuthenticatedRequest} from "../middleware/auth.middleware";
import {getSellerEligibilityMap} from "../services/sellerEligibility.service";
const router=Router();
const services=["Barbering & Grooming","Beauty & Personal Care Services","Tutoring & Academic Services","Design & Digital Services","Photography & Media","Repairs & Technical Services","Laundry & Cleaning","Transportation & Errands","Other Services"];
router.get("/qr/:vendor",async(req,res)=>{
 const id=req.params.vendor;
 if(!/^[a-z0-9_-]{1,80}$/i.test(id))return res.sendStatus(400);
 const png=await require("qrcode").toBuffer("https://campus-mart.com.ng/seller/"+id,{width:600,margin:4});
 res.set("Cache-Control","public, max-age=86400").type("png").send(png)
});
type Plan={days:number[],start:number,end:number,minutes:number,max:number|null,portfolio:string,open:boolean};
router.get("/schedule/:id",async(req,res)=>{
 const product=Number(req.params.id);
 if(!Number.isSafeInteger(product))return res.sendStatus(400);
 await prepare();
 const item=await p.product.findUnique({where:{id:product}});
 if(!item||!services.includes(item.category)||item.isArchived||item.moderationHiddenAt||!(await getSellerEligibilityMap([item.vendorId])).get(item.vendorId)?.canSell)return res.sendStatus(404);
 const [row]=await p.$queryRaw<{config:Plan}[]>`SELECT config FROM cm_shops.schedule WHERE product=${product} AND vendor=${item.vendorId}`;
 res.set("Cache-Control","no-store").json({plan:row?.config??null,price:item.price});
});
import care from "./care";
router.use("/desk",care);
router.use(requireAuth);
router.get("/inbox",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const notifications=await p.$queryRaw`SELECT * FROM (
 SELECT id,type::text kind,title,message,("createdAt" AT TIME ZONE 'UTC') AS stamp,"readAt" IS NOT NULL AS seen,NULL::text vendor,NULL::text image FROM "Notification" WHERE "userId"=${id}
 UNION ALL SELECT k,kind,title,body,stamp,seen,vendor,image FROM cm_shops.inbox WHERE uid=${id}
 ) t ORDER BY stamp DESC LIMIT 100`;
 res.set("Cache-Control","no-store").json({success:true,notifications});
});
router.get("/badge",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const [row]=await p.$queryRaw<{total:number}[]>`SELECT ((SELECT count(*) FROM cm_shops.inbox WHERE uid=${id} AND NOT seen)+(SELECT count(*) FROM "Notification" WHERE "userId"=${id} AND "readAt" IS NULL))::int total`;
 res.set("Cache-Control","no-store").json({success:true,unreadCount:row.total});
});
router.post("/seen",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id,key=req.body?.id;
 if(typeof key!=="string"||!key)return res.sendStatus(400);
 await p.$transaction(async tx=>{
 await tx.$executeRaw`UPDATE cm_shops.inbox SET seen=true,pending=false WHERE uid=${id} AND (${key}='*' OR k=${key})`;
 await tx.$executeRaw`UPDATE "Notification" SET "readAt"=now() AT TIME ZONE 'UTC' WHERE "userId"=${id} AND "readAt" IS NULL AND (${key}='*' OR id=${key})`;
 });
 res.json({success:true});
});
router.get("/",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const following=await p.$queryRaw`SELECT f.vendor,f.mode,v."businessName" AS name FROM cm_shops.follow f JOIN public."VendorProfile" v ON v."userId"=f.vendor WHERE f.buyer=${id} ORDER BY name`;
 const bookings=await p.$queryRaw`SELECT b.id,b.slot,b.status,b.product,b.vendor=${id} AS incoming,p.title,CASE WHEN b.vendor=${id} THEN u.name ELSE v."businessName" END AS party FROM cm_shops.booking b JOIN public."Product" p ON p.id=b.product JOIN public."User" u ON u.id=b.buyer JOIN public."VendorProfile" v ON v."userId"=b.vendor WHERE b.buyer=${id} OR b.vendor=${id} ORDER BY (b.slot>now()) DESC,abs(extract(epoch FROM b.slot-now())) LIMIT 100`;
 res.set("Cache-Control","no-store").json({success:true,following,bookings});
});
router.post("/",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const {action,vendor,product,price,hours,slot,booking}=req.body||{};
 const fail=(message:string)=>res.status(400).json({success:false,message});
 try{
 if(action==="shopMode"&&typeof vendor==="string"&&["all","highlights","silent"].includes(req.body.mode)){
 await p.$executeRaw`UPDATE cm_shops.follow SET mode=${req.body.mode},since=now() WHERE buyer=${id} AND vendor=${vendor}`;
 await p.$executeRaw`DELETE FROM cm_shops.inbox WHERE uid=${id} AND vendor=${vendor}`;
 }else if(action==="follow"||action==="unfollow"){
 if(typeof vendor!=="string"||vendor===id)return fail("Choose another shop.");
 if(action==="follow"){
 if(!(await getSellerEligibilityMap([vendor])).get(vendor)?.canSell)return fail("Shop unavailable.");
 await p.$executeRaw`INSERT INTO cm_shops.follow(buyer,vendor) VALUES(${id},${vendor}) ON CONFLICT DO NOTHING`;
 }else{
 await p.$executeRaw`DELETE FROM cm_shops.follow WHERE buyer=${id} AND vendor=${vendor}`;
 await p.$executeRaw`DELETE FROM cm_shops.inbox WHERE uid=${id} AND vendor=${vendor}`;
 }
 }else if(["confirmed","declined","cancelled"].includes(action)&&typeof booking==="string"){
 const count=await p.$transaction(async tx=>{
 if(action==="cancelled")return tx.$executeRaw`UPDATE cm_shops.booking SET status='cancelled' WHERE id=${booking} AND (buyer=${id} OR vendor=${id}) AND status IN ('pending','confirmed') AND slot>now()`;
 if(action==="confirmed"){
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${id}))`;
 const [b]=await tx.$queryRaw<{product:number,slot:Date,minutes:number}[]>`SELECT product,slot,minutes FROM cm_shops.booking WHERE id=${booking} AND vendor=${id} AND status='pending'`;
 if(!b||!(await available(tx,id,b.product,b.slot,b.minutes)))return 0;
 }
 return tx.$executeRaw`UPDATE cm_shops.booking SET status=${action} WHERE id=${booking} AND vendor=${id} AND status='pending' AND slot>now()`;
 });
 if(!count)return fail("This request is no longer available.");
 await p.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,image)
 SELECT CASE WHEN b.vendor=${id} THEN b.buyer ELSE b.vendor END,'booking:'||b.id,'booking','Booking '||b.status,p.title,p.images[1]
 FROM cm_shops.booking b JOIN "Product" p ON p.id=b.product WHERE b.id=${booking}
 ON CONFLICT(uid,k) DO UPDATE SET title=excluded.title,stamp=now(),pending=true,seen=false`.catch(()=>console.warn("Booking alert unavailable"));
 }else{
 if(!Number.isSafeInteger(product))return fail("Choose a listing.");
 const item=await p.product.findUnique({where:{id:product}});
 if(!item||item.isArchived||item.moderationHiddenAt||!(await getSellerEligibilityMap([item.vendorId])).get(item.vendorId)?.canSell)return fail("Listing unavailable.");
 if(action==="watch"||action==="unwatch"){
 if(action==="watch")await p.$executeRaw`INSERT INTO cm_shops.watch(product,uid) VALUES(${product},${id}) ON CONFLICT DO NOTHING`;
 else await p.$executeRaw`DELETE FROM cm_shops.watch WHERE product=${product} AND uid=${id}`;
 }else if(action==="schedule"&&services.includes(item.category)&&item.vendorId===id){
 const c:Plan=req.body.plan;
 if(!c||!Array.isArray(c.days)||!c.days.length||c.days.length>7||!c.days.every(x=>Number.isInteger(x)&&x>=0&&x<=6)||![c.start,c.end,c.minutes].every(Number.isSafeInteger)||c.start<0||c.end>24||c.minutes<30||c.minutes%30||c.minutes>60*(c.end-c.start)||typeof c.open!=="boolean"||typeof c.portfolio!=="string"||c.portfolio.length>300||(c.portfolio&&!/^https:\/\/[^\s]+$/i.test(c.portfolio))||(c.max!==null&&(!Number.isSafeInteger(c.max)||c.max<item.price)))return fail("Check the days, price and working hours. Use a secure portfolio link.");
 const plan=JSON.stringify({days:c.days,start:c.start,end:c.end,minutes:c.minutes,max:c.max,portfolio:c.portfolio,open:c.open});
 await p.$executeRaw`INSERT INTO cm_shops.schedule VALUES(${product},${id},${plan}::jsonb) ON CONFLICT(product) DO UPDATE SET config=excluded.config,vendor=excluded.vendor`;
 }else if(action==="book"){
 const when=new Date(slot);
 if(!services.includes(item.category)||item.vendorId===id||typeof slot!=="string"||!(when.getTime()>Date.now()&&when.getTime()<Date.now()+90*86400000)||when.getTime()%1800000!==0)return fail("Choose a future half-hour slot within 90 days.");
 const minutes=await available(p,item.vendorId,product,when);
 if(!minutes)return fail("Outside working hours or already booked. Choose another time.");
 const uid=randomUUID();
 if(!await p.$executeRaw`INSERT INTO cm_shops.booking(id,buyer,vendor,product,slot,minutes) SELECT ${uid},${id},${item.vendorId},${product},${when},${minutes} WHERE NOT EXISTS (SELECT 1 FROM cm_shops.booking WHERE vendor=${item.vendorId} AND slot=${when} AND status='confirmed')`)return fail("Slot unavailable.");
 await p.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,image)
 SELECT CASE WHEN b.vendor=${id} THEN b.buyer ELSE b.vendor END,'booking:'||b.id,'booking','Booking '||b.status,p.title,p.images[1]
 FROM cm_shops.booking b JOIN "Product" p ON p.id=b.product WHERE b.id=${uid}
 ON CONFLICT(uid,k) DO UPDATE SET title=excluded.title,stamp=now(),pending=true,seen=false`.catch(()=>console.warn("Booking alert unavailable"));
 }else if(item.vendorId===id&&action==="end")await p.$executeRaw`DELETE FROM cm_shops.sale WHERE product=${product} AND vendor=${id}`;
 else if(item.vendorId===id&&action==="sale"&&!services.includes(item.category)&&Number.isSafeInteger(price)&&price>0&&price<item.price&&[1,6,12,24,48].includes(hours)){
 const expires=new Date(Date.now()+hours*3600000);
 await p.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(51,${product}::int)`;
 const [prior]=await tx.$queryRaw<{price:number}[]>`SELECT price FROM cm_shops.sale WHERE product=${product} AND expires>now()`;
 await tx.$executeRaw`INSERT INTO cm_shops.sale VALUES(${product},${id},${price},${expires}) ON CONFLICT(product) DO UPDATE SET price=excluded.price,expires=excluded.expires`;
 if(!prior||price<prior.price)await tx.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,image)
 SELECT w.uid,'sale:'||w.product,'sale','Price drop',p.title,p.images[1] FROM cm_shops.watch w JOIN "Product" p ON p.id=w.product WHERE w.product=${product} AND w.uid<>${id}
 ON CONFLICT(uid,k) DO UPDATE SET stamp=now(),pending=true,seen=false,body=excluded.body,image=excluded.image`;
 });
 }else return fail("Use a lower whole-naira price on your own product.")
 }
 res.json({success:true})
 }catch(e:any){if(e?.meta?.code==="23505")return fail("This slot is taken or already requested.");throw e}
});
export default router;

async function available(tx:import("../generated/prisma/client").Prisma.TransactionClient,vendor:string,product:number,slot:Date,duration?:number){
 const [row]=await tx.$queryRaw<{config:Plan}[]>`SELECT config FROM cm_shops.schedule WHERE product=${product} AND vendor=${vendor}`;
 const c=row?.config,minutes=c?.minutes??30;
 const wat=new Date(slot.getTime()+3600000), t=wat.getUTCHours()*60+wat.getUTCMinutes();
 if((duration&&duration!==minutes)||(c&&(!c.open||!c.days.includes(wat.getUTCDay())||t<c.start*60||t+minutes>c.end*60)))return 0;
 const end=new Date(slot.getTime()+minutes*60000);
 const busy=await tx.$queryRaw<unknown[]>`SELECT 1 FROM cm_shops.booking WHERE vendor=${vendor} AND status='confirmed' AND slot < ${end} AND slot+minutes*interval '1 minute'>${slot} LIMIT 1`;
 return busy.length?0:minutes
}

/* CampusMart 084 */
