import {Router} from "express";
import {requireAuth,type AuthenticatedRequest} from "../middleware/auth.middleware";
import {requireAdmin,requireAdminRole} from "../middleware/adminAuth.middleware";
import {AdminRole} from "../generated/prisma/client";
import {prisma} from "../lib/prisma";
import {tester} from "../services/testOrders";
import {normalize,ensurePromos,quotePromo,PromoError} from "../services/promotions";
const router=Router();
router.post("/promo",requireAuth,async(req:AuthenticatedRequest,res)=>{
 try{
 const id=req.user!.id;
 await ensurePromos();
 const quote=await prisma.$transaction(tx=>quotePromo(tx,req.body?.code,id,tester(id)));
 res.json({success:true,...quote})
 }catch(e){res.status(e instanceof PromoError?400:503).json({success:false,message:e instanceof PromoError?e.message:"Unable to check promo. Please retry."})}
});
router.use("/promotions",requireAdmin,requireAdminRole(AdminRole.super_admin));
router.get("/promotions",async(req,res)=>{
 await ensurePromos();
 const items=await prisma.$queryRaw`SELECT c.*,count(r.checkout) FILTER(WHERE NOT r.sandbox)::int AS used,count(r.checkout) FILTER(WHERE r.sandbox)::int AS tests
 FROM cm_promos.campaign c LEFT JOIN cm_promos.claim r ON c.code=r.code GROUP BY c.code ORDER BY c.created DESC`;
 res.json({items,campuses:await prisma.university.findMany({select:{id:true,name:true},orderBy:{name:"asc"}})})
});
router.post("/promotions",async(req,res)=>{
 try{
 const {discount,capacity,per_user,expires,active,campus,first_only}=req.body||{};
 const code=normalize(req.body?.code);
 await ensurePromos();
 if(typeof active==="boolean"){
 if(!await prisma.$executeRaw`UPDATE cm_promos.campaign SET active=${active} WHERE code=${code}`)throw new PromoError("Unknown code.");
 }else{
 const end=new Date(expires);
 if(![discount,capacity,per_user].every(n=>Number.isSafeInteger(n)&&n>0)||discount>100||capacity>1000000||per_user>capacity||!(end.getTime()>Date.now())||typeof campus!=="string"||typeof first_only!=="boolean")throw new PromoError("Check the discount, expiry and usage limits.");
 if(campus&&!await prisma.university.findUnique({where:{id:campus}}))throw new PromoError("Select a valid campus.");
 if(!await prisma.$executeRaw`INSERT INTO cm_promos.campaign(code,discount,capacity,per_user,expires,campus,first_only) VALUES(${code},${discount},${capacity},${per_user},${end},${campus},${first_only}) ON CONFLICT DO NOTHING`)throw new PromoError("Code already exists.");
 }
 res.json({success:true})
 }catch(e){res.status(e instanceof PromoError?400:503).json({message:e instanceof PromoError?e.message:"Could not save campaign."})}
});
export default router;
