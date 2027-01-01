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
router.use(requireAuth);
router.get("/",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const following=await p.$queryRaw`SELECT f.vendor,v."businessName" AS name FROM cm_shops.follow f JOIN public."VendorProfile" v ON v."userId"=f.vendor WHERE f.buyer=${id} ORDER BY name`;
 const bookings=await p.$queryRaw`SELECT b.id,b.slot,b.status,b.product,b.vendor=${id} AS incoming,p.title,CASE WHEN b.vendor=${id} THEN u.name ELSE v."businessName" END AS party FROM cm_shops.booking b JOIN public."Product" p ON p.id=b.product JOIN public."User" u ON u.id=b.buyer JOIN public."VendorProfile" v ON v."userId"=b.vendor WHERE b.buyer=${id} OR b.vendor=${id} ORDER BY (b.slot>now()) DESC,abs(extract(epoch FROM b.slot-now())) LIMIT 100`;
 res.set("Cache-Control","no-store").json({success:true,following,bookings});
});
router.post("/",async(req:AuthenticatedRequest,res)=>{
 await prepare();const id=req.user!.id;
 const {action,vendor,product,price,hours,slot,booking}=req.body||{};
 const fail=(message:string)=>res.status(400).json({success:false,message});
 try{
 if(action==="follow"||action==="unfollow"){
 if(typeof vendor!=="string"||vendor===id)return fail("Choose another shop.");
 if(action==="follow"){
 if(!(await getSellerEligibilityMap([vendor])).get(vendor)?.canSell)return fail("Shop unavailable.");
 await p.$executeRaw`INSERT INTO cm_shops.follow VALUES(${id},${vendor}) ON CONFLICT DO NOTHING`;
 }else await p.$executeRaw`DELETE FROM cm_shops.follow WHERE buyer=${id} AND vendor=${vendor}`;
 }else if(["confirmed","declined","cancelled"].includes(action)&&typeof booking==="string"){
 const count=action==="cancelled"?await p.$executeRaw`UPDATE cm_shops.booking SET status='cancelled' WHERE id=${booking} AND (buyer=${id} OR vendor=${id}) AND status IN ('pending','confirmed') AND slot>now()`:
 await p.$executeRaw`UPDATE cm_shops.booking SET status=${action} WHERE id=${booking} AND vendor=${id} AND status='pending' AND slot>now()`;
 if(!count)return fail("This request is no longer available.");
 }else{
 if(!Number.isSafeInteger(product))return fail("Choose a listing.");
 const item=await p.product.findUnique({where:{id:product}});
 if(!item||item.isArchived||item.moderationHiddenAt||!(await getSellerEligibilityMap([item.vendorId])).get(item.vendorId)?.canSell)return fail("Listing unavailable.");
 if(action==="book"){
 const when=new Date(slot);
 if(!services.includes(item.category)||item.vendorId===id||typeof slot!=="string"||!(when.getTime()>Date.now()&&when.getTime()<Date.now()+90*86400000)||when.getTime()%1800000!==0)return fail("Choose a future half-hour slot within 90 days.");
 const uid=randomUUID();
 if(!await p.$executeRaw`INSERT INTO cm_shops.booking(id,buyer,vendor,product,slot) SELECT ${uid},${id},${item.vendorId},${product},${when} WHERE NOT EXISTS (SELECT 1 FROM cm_shops.booking WHERE vendor=${item.vendorId} AND slot=${when} AND status='confirmed')`)return fail("Slot unavailable.");
 }else if(item.vendorId===id&&action==="end")await p.$executeRaw`DELETE FROM cm_shops.sale WHERE product=${product} AND vendor=${id}`;
 else if(item.vendorId===id&&action==="sale"&&!services.includes(item.category)&&Number.isSafeInteger(price)&&price>0&&price<item.price&&[1,6,12,24,48].includes(hours)){
 const expires=new Date(Date.now()+hours*3600000);
 await p.$executeRaw`INSERT INTO cm_shops.sale VALUES(${product},${id},${price},${expires}) ON CONFLICT(product) DO UPDATE SET price=excluded.price,expires=excluded.expires`;
 }else return fail("Use a lower whole-naira price on your own product.")
 }
 res.json({success:true})
 }catch(e:any){if(e?.meta?.code==="23505")return fail("This slot is taken or already requested.");throw e}
});
export default router;
