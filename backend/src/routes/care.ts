import {Router,type Response,type RequestHandler} from "express";
import multer from "multer";
import {randomUUID} from "node:crypto";
import {prisma as db} from "../lib/prisma";
import {requireAuth,type AuthenticatedRequest} from "../middleware/auth.middleware";
import {requireAdmin,type AuthenticatedAdminRequest} from "../middleware/adminAuth.middleware";
import {prepare} from "../services/community";

const router=Router();
const closed=["Resolved","Approved","Declined"];
const topics=["Orders","Payments","Selling","Verification","Shop name","Personal name","Safety","Messages","Account","Technical","Other"];
const upload=multer({storage:multer.memoryStorage(),limits:{files:1,fields:6,fileSize:3*1024*1024,fieldSize:5000}}).single("file");
const file:RequestHandler=(req,res,next)=>upload(req,res,e=>e?res.status(400).json({message:"Use one image under 3 MB."}):next());
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
type Ticket={allowReplies:boolean;modified:Date;id:string;uid:string;topic:string;state:string;original:string|null;proposed:string|null;proof:boolean;agent:string|null};
function bad(res:Response,message:string){return res.status(400).json({message})}
function safe(fn:(req:AuthenticatedRequest & AuthenticatedAdminRequest,res:Response)=>Promise<unknown>):RequestHandler{
 return (req,res,next)=>{res.set("Cache-Control","private, no-store");void fn(req as AuthenticatedRequest & AuthenticatedAdminRequest,res).catch(e=>{
  if(res.headersSent)return next(e);
  if(e?.message==="READ_ONLY"){res.status(403).json({message:"This announcement is read-only."});return}
  res.status(409).json({message:e?.code==="P2010"&&e?.meta?.code==="23505"?"An open request already exists.":"Could not save or load this request. Refresh and check its status."});
 })}
}
function attachment(f?:Express.Multer.File){
 if(!f)return null;
 const b=f.buffer;
 const mime=b.subarray(0,3).toString("hex")==="ffd8ff"?"image/jpeg":b.subarray(0,8).toString("hex")==="89504e470d0a1a0a"?"image/png":
 b.subarray(0,4).toString()==="RIFF"&&b.subarray(8,12).toString()==="WEBP"?"image/webp":"";
 return mime?{mime,data:b}:null
}
let cleaned=0;
async function clean(){
 if(Date.now()-cleaned<3600000)return;
 await db.$executeRaw`UPDATE cm_care.ticket SET proof=NULL,mime=NULL WHERE proof IS NOT NULL AND uploaded<now()-interval '30 days'`;
 cleaned=Date.now()
}
async function list(uid:string|null){
 await clean();
 return db.$queryRaw`SELECT t.id,t.topic,t.subject,t.allow_replies AS "allowReplies",t.state,t.proposed,t.original,to_char(t.modified AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS modified,t.received,
 CASE WHEN t.proof IS NULL THEN false ELSE true END AS proof,
 CASE WHEN ${uid}::text IS NULL THEN u.name END AS customer,
 CASE WHEN ${uid}::text IS NULL THEN u.email END AS email,
 CASE WHEN ${uid}::text IS NULL THEN t.agent END AS agent,
 (SELECT json_agg(json_build_object('id',e.id,'team',e.actor IS NOT NULL,'body',e.body,'sent',e.sent,'internal',e.internal) ORDER BY e.sent,e.id)
 FROM cm_care.entry e WHERE e.ticket=t.id AND (NOT e.internal OR ${uid}::text IS NULL)) entries
 FROM cm_care.ticket t JOIN public."User" u ON u.id=t.uid WHERE (${uid}::text IS NULL OR t.uid=${uid})
 ORDER BY t.modified DESC LIMIT 150`
}
router.use("/admin",requireAdmin,(req:AuthenticatedAdminRequest,res,next)=>{
 if(req.admin?.role!=="super_admin")return res.status(403).json({message:"Super Admin access required."});
 next()
});
router.get("/admin",safe(async(_,res)=>res.json({tickets:await list(null)})));
router.get("/admin/proof/:id",safe(async(req,res)=>{
 const [r]=await db.$queryRaw<{proof:Uint8Array;mime:string}[]>`SELECT proof,mime FROM cm_care.ticket WHERE id=${String(req.params.id)} AND uploaded>now()-interval '30 days'`;
 if(!r?.proof)return res.sendStatus(404);
 res.set({"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'"}).type(r.mime).send(Buffer.from(r.proof))
}));
router.post("/admin",safe(async(req,res)=>{
 const actor=req.admin!.id,id=text(req.body.id)||randomUUID(),op=text(req.body.action),body=text(req.body.message),recipient=text(req.body.recipient);
 const toggle=op==="Enable replies"||op==="Disable replies";
 const subject=text(req.body.subject);
 if(subject.length>120||/[\r\n]/.test(subject))return bad(res,"Use a single subject line of up to 120 characters.");
 if(!["Message","Enable replies","Disable replies","Reply","Private note","Assign to me","Request evidence","Approve","Decline","Resolve"].includes(op)||body.length>2000)return bad(res,"Check the action and message length.");
 if(!body&&["Message","Reply","Private note","Decline","Request evidence"].includes(op))return bad(res,"Enter a message.");
 await prepare();
 await db.$transaction(async tx=>{
  if(op==="Message")await tx.$executeRaw`INSERT INTO cm_care.ticket(id,uid,topic,allow_replies,subject) VALUES(${id},${recipient},'CampusMart',${req.body.allowReplies===true},${subject||null})`;
  const [t]=await tx.$queryRaw<Ticket[]>`SELECT allow_replies AS "allowReplies",id,uid,modified,topic,state,original,proposed,agent,(proof IS NOT NULL AND uploaded>now()-interval '30 days') AS proof FROM cm_care.ticket WHERE id=${id} FOR UPDATE`;
  if(!t||closed.includes(t.state))throw Error();
  if(toggle){
   if(t.topic!=="CampusMart"||t.modified.toISOString()!==req.body.revision)throw Error();
   await tx.$executeRaw`UPDATE cm_care.ticket SET allow_replies=${op==="Enable replies"},modified=now() WHERE id=${id}`;
   await tx.$executeRaw`INSERT INTO cm_care.entry(id,ticket,actor,body,internal) VALUES(${randomUUID()},${id},${actor},${op},true)`;
   return;
  }
  if(!t.allowReplies&&op==="Request evidence")throw Error();
  const internal=op==="Private note"||op==="Assign to me";
  const state=op==="Approve"?"Approved":op==="Decline"?"Declined":op==="Resolve"?"Resolved":op==="Request evidence"?"Evidence needed":op==="Private note"?t.state:"In review";
  if(op==="Approve"&&(t.modified.toISOString()!==req.body.revision||!t.proof||!t.proposed||req.body.confirm!==t.proposed))throw Error();
  if(op==="Resolve"&&t.proposed)throw Error();
  const note=op==="Assign to me"?"Assigned to "+req.admin!.name:body|| (op==="Approve"?"Your requested name change has been approved.":"Your support request is resolved.");
  await tx.$executeRaw`UPDATE cm_care.ticket SET state=${state},agent=${actor},modified=now(),proof=CASE WHEN ${closed.includes(state)} THEN NULL ELSE proof END WHERE id=${id}`;
  if(op==="Approve"){
    await tx.$queryRaw`SELECT set_config('cm_care.approval',${id},true)`;
    const count=t.topic==="Shop name"?await tx.$executeRaw`UPDATE public."VendorProfile" SET "businessName"=${t.proposed},"updatedAt"=now() WHERE "userId"=${t.uid} AND "businessName"=${t.original}`:
      await tx.$executeRaw`UPDATE public."User" SET name=${t.proposed},"updatedAt"=now() WHERE id=${t.uid} AND name=${t.original}`;
    if(count!==1)throw Error()
  }
  const entry=randomUUID();
  await tx.$executeRaw`INSERT INTO cm_care.entry(id,ticket,actor,body,internal) VALUES(${entry},${id},${actor},${note},${internal})`;
  if(!internal)await tx.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,pending) VALUES(${t.uid},${'care:'+entry},'support',${op==="Message"?(subject||"CampusMart Official"):"Support · "+t.topic},${note},false)`;
 });
 res.json({success:true})
}));
router.use(requireAuth);
router.get("/",safe(async(req,res)=>res.json({tickets:await list(req.user!.id)})));
router.post("/",file,safe(async(req,res)=>{
 const uid=req.user!.id,topic=text(req.body.topic),body=text(req.body.message),id=text(req.body.id),name=text(req.body.name).replace(/\s+/g," "),proof=attachment(req.file);
 const rename=["Personal name","Shop name"].includes(topic);
 if(req.file&&!proof)return bad(res,"Attach a JPG, PNG or WebP image.");
 if(body.length<2||body.length>2000)return bad(res,"Enter 2 to 2,000 characters.");
 if(!id&&(!topics.includes(topic)||rename&&(!proof||name.length<2||name.length>80||/[\x00-\x1F]/.test(name))))return bad(res,"Provide a new name and an image showing proof.");
 await db.$transaction(async tx=>{
  const ticket=id||randomUUID();
  await tx.$queryRaw`SELECT id FROM public."User" WHERE id=${uid} FOR UPDATE`;
  const [quota]=await tx.$queryRaw<{n:number}[]>`SELECT count(*)::int n FROM cm_care.entry e JOIN cm_care.ticket t ON t.id=e.ticket WHERE t.uid=${uid} AND e.actor IS NULL AND e.sent>now()-interval '1 day'`;
  if(quota.n>=30)throw Error();
  if(!id){
   const u=await tx.user.findUniqueOrThrow({where:{id:uid},select:{name:true,vendorProfile:{select:{businessName:true}}}});
   const original=topic==="Shop name"?u.vendorProfile?.businessName:u.name;
   if(rename&&(!original||original===name))throw Error();
   await tx.$executeRaw`INSERT INTO cm_care.ticket(id,uid,topic,original,proposed) VALUES(${ticket},${uid},${topic},${rename?original!:null},${rename?name:null})`
  }
  const [t]=await tx.$queryRaw<Ticket[]>`SELECT state,allow_replies AS "allowReplies" FROM cm_care.ticket WHERE id=${ticket} AND uid=${uid} FOR UPDATE`;
  if(!t||closed.includes(t.state))throw Error();
  if(!t.allowReplies)throw new Error("READ_ONLY");
  if(proof)await tx.$executeRaw`UPDATE cm_care.ticket SET proof=${proof.data},mime=${proof.mime},uploaded=now() WHERE id=${ticket}`;
  await tx.$executeRaw`UPDATE cm_care.ticket SET modified=now(),state='Open' WHERE id=${ticket}`;
  await tx.$executeRaw`INSERT INTO cm_care.entry(id,ticket,body) VALUES(${randomUUID()},${ticket},${body})`
 });
 res.json({success:true})
}));
export default router;
