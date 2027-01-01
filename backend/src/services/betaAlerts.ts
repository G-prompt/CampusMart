import jwt from "jsonwebtoken";
import {createHash} from "node:crypto";
import {Response} from "express";
import {AuthenticatedRequest} from "../middleware/auth.middleware";
import {prisma as db} from "../lib/prisma";
const env=process.env;
const ready=()=>env.CM_ALERTS==="true";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function number(id:string):string{
  try{
    const phone=JSON.parse(env.CM_VERIFIED_NUMBERS||"{}")[id];
    return typeof phone==="string"&&/^[1-9]\d{7,14}$/.test(phone)?phone:"";
  }catch{return ""}
}
function whatsapp(id:string){return !!(number(id)&&env.CM_WA_TEMPLATE&&env.CM_WA_TOKEN&&env.CM_WA_SENDER&&/^v\d+\.\d+$/.test(env.CM_GRAPH_VERSION||""))}
export async function settings(req:AuthenticatedRequest,res:Response){
  if(!req.user)return res.sendStatus(401);
  const id=req.user.id;
  if(!ready())return res.json({enabled:false});
  try{
    const phone=number(id), binding=hash(phone);
    if(req.method==="POST"){
      const value=req.body?.whatsapp;
      if(typeof value!=="boolean"||value&&(!whatsapp(id)||req.body.binding!==binding))return res.sendStatus(400);
      await db.$executeRaw`INSERT INTO cm_optin(uid,binding,allowed) VALUES (${id},${binding},${value}) ON CONFLICT(uid) DO UPDATE SET binding=excluded.binding,allowed=excluded.allowed,changed=now()`;
    }
    const [opt]=await db.$queryRaw<{allowed:boolean}[]>`SELECT allowed FROM cm_optin WHERE uid=${id} AND binding=${binding}`;
    return res.json({enabled:true,available:whatsapp(id),binding,end:phone.slice(-4),whatsapp:opt?.allowed===true});
  }catch{return res.sendStatus(503)}
}
export async function presence(req:AuthenticatedRequest,res:Response){
  if(!req.user)return res.sendStatus(401);
  if(!ready())return req.body?.diagnose===true?res.status(503).json({message:"CM_ALERTS is off on Render."}):res.sendStatus(204);
  const id=req.user.id,platform=req.body?.platform,token=req.body?.token;
  if(!["android","web"].includes(platform)||typeof platform!=="string")return res.sendStatus(400);
  const key=hash(req.headers.authorization||"");
  try{
    if(req.body.logout===true){
      await db.$executeRaw`DELETE FROM cm_device WHERE uid=${id} AND session=${key} AND platform=${platform}`;
    }else{
      const push=platform==="android"&&typeof token==="string"&&token.length>40&&token.length<=4096?token:null;
      await db.$transaction(async tx=>{
      if(push){
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${push}))`;
        await tx.$executeRaw`DELETE FROM cm_device WHERE push=${push} AND (uid<>${id} OR session<>${key})`;
      }
      await tx.$executeRaw`INSERT INTO cm_device(uid,session,platform,push) VALUES(${id},${key},${platform},${push})
      ON CONFLICT(uid,session,platform) DO UPDATE SET seen=now(),push=excluded.push`;
      });
      if(req.body.diagnose===true&&platform==="android"){
        if(!push)return res.status(400).json({message:"No Firebase token supplied."});
        if(!env.CM_FCM_SERVICE_ACCOUNT)return res.status(503).json({message:"Firebase credentials missing on Render."});
        try{
          const result=await sendChecked(push,"updates","",true);
          if(result.ok)return res.json({success:true,message:"Phone registered. Firebase accepted a validation request. Now test a real message."});
          return res.status(502).json({message:"Firebase rejected validation: "+result.reason});
        }catch{return res.status(502).json({message:"Firebase authentication failed. Check Render logs."})}
      }
    }
    return res.sendStatus(204);
  }catch(e){report("registration",e);return res.status(503).json({message:"Registration failed. Check cm_device in Supabase and Render logs."})}
}
let bearer="",until=0;
async function push(token:string,target:string,chat="",validate=false){
  const service=JSON.parse(env.CM_FCM_SERVICE_ACCOUNT!);
  if(Date.now()>=until){
    const assertion=jwt.sign({scope:"https://www.googleapis.com/auth/firebase.messaging"},service.private_key,{algorithm:"RS256",issuer:service.client_email,audience:"https://oauth2.googleapis.com/token",expiresIn:3600});
    const auth=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(8000)});
    if(!auth.ok){console.warn("CM Firebase OAuth HTTP",auth.status);throw Error();}
    bearer=(await auth.json() as any).access_token;
    until=Date.now()+3000000;
  }
  return fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(service.project_id)+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({validate_only:validate,message:{token,data:{cm_target:target,cm_chat:chat},notification:{title:"CampusMart",body:target==="wishlist"?"A saved item is on flash sale.":chat?"You have a new message.":"Your order has an update."},android:{ttl:"300s",priority:"HIGH",notification:{channel_id:"campus_chime_1",sound:"campus_pop",tag:chat||target}}}})});
}
let running=false;
export async function dispatch(){
  if(!ready()||running)return;
  running=true;
  try{
    if(prepared)await db.$executeRaw`DELETE FROM cm_chat_alert WHERE sent<now()-interval '1 day'`;
    await db.$executeRaw`DELETE FROM cm_device WHERE seen < now()-interval '7 days'`;
    if(env.CM_FCM_SERVICE_ACCOUNT){queueChat();await priceAlerts().catch(()=>console.warn("Price alert unavailable"))}
    const rows=await db.$queryRaw<{id:string;uid:string;push:string|null;wa:boolean;target:string}[]>`
      SELECT n.id,CASE WHEN n.type='order_received' THEN 'seller' WHEN n."orderId" IS NOT NULL THEN 'orders' ELSE 'updates' END AS target,n."userId" uid,d.push,n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes' wa
      FROM "Notification" n JOIN "User" u ON u.id=n."userId"
      LEFT JOIN LATERAL (SELECT push FROM cm_device WHERE uid=u.id AND push IS NOT NULL AND seen <= now()-interval '70 seconds' ORDER BY seen DESC LIMIT 1) d ON true
      WHERE u."accountSuspendedAt" IS NULL AND n."readAt" IS NULL
        AND n."createdAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '30 minutes' AND (now() AT TIME ZONE 'UTC')-interval '15 seconds'
        AND NOT EXISTS(SELECT 1 FROM cm_device WHERE uid=u.id AND seen>now()-interval '70 seconds')
        AND ((n."createdAt">=(now() AT TIME ZONE 'UTC')-interval '10 minutes' AND d.push IS NOT NULL)
        OR (n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes' AND n.type IN ('order_received','order_ready','order_cancelled') AND EXISTS(SELECT 1 FROM cm_optin WHERE uid=u.id AND allowed)))
        AND NOT EXISTS(SELECT 1 FROM cm_sent WHERE nid=n.id AND wa=(n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes'))
      ORDER BY n."createdAt" DESC LIMIT 100`;
    for(const r of rows){
      if(r.wa?!whatsapp(r.uid):!env.CM_FCM_SERVICE_ACCOUNT)continue;
      const binding=hash(number(r.uid));
      const claimed=await db.$executeRaw`INSERT INTO cm_sent(nid,wa) SELECT id,${r.wa} FROM "Notification" WHERE id=${r.id} AND "readAt" IS NULL
        AND NOT EXISTS(SELECT 1 FROM cm_device WHERE uid=${r.uid} AND seen>now()-interval '70 seconds')
        AND (NOT ${r.wa} OR EXISTS(SELECT 1 FROM cm_optin WHERE uid=${r.uid} AND binding=${binding} AND allowed AND changed<("Notification"."createdAt" AT TIME ZONE 'UTC'))) ON CONFLICT DO NOTHING`;
      if(!claimed)continue;
      try{
        const result=r.wa?await fetch("https://graph.facebook.com/"+env.CM_GRAPH_VERSION+"/"+encodeURIComponent(env.CM_WA_SENDER!)+"/messages",{method:"POST",headers:{Authorization:"Bearer "+env.CM_WA_TOKEN,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({messaging_product:"whatsapp",to:number(r.uid),type:"template",template:{name:env.CM_WA_TEMPLATE,language:{code:env.CM_WA_LANGUAGE||"en_US"}}})}):await push(r.push!,r.target);
        if(!result.ok)console.warn("Alert provider declined request",result.status);
      }catch{console.warn("Alert attempt failed")}
    }
  }catch(e){report("dispatch",e)}finally{running=false}
}

function report(stage:string,error:unknown){
 const e=error as {code?:string,meta?:{code?:string}};
 const code=String(e?.meta?.code||e?.code||"unknown");
 console.warn("CM alerts",stage,/^[A-Z0-9_]{3,28}$/.test(code)?code:"error");
}
async function sendChecked(token:string,target:string,chat:string,validate=false){
 const response=await push(token,target,chat,validate);
 if(response.ok)return {ok:true,reason:"OK"};
 const json=await response.json().catch(()=>({})) as {error?:{status?:string,details?:{errorCode?:string}[]}};
 const raw=json.error?.details?.find(d=>d.errorCode)?.errorCode||json.error?.status||"";
 const reason=/^[A-Z_]{3,48}$/.test(raw)?raw:"HTTP "+response.status;
 if(response.status===401)until=0;
 console.warn("CM Firebase HTTP",response.status,reason);
 if(reason==="UNREGISTERED")await db.$executeRaw`UPDATE cm_device SET push=NULL WHERE push=${token}`;
 return {ok:false,reason};
}
let sending=false,pending=false,prepared=false;
export function queueChat(){
 if(!ready()||!env.CM_FCM_SERVICE_ACCOUNT)return;
 if(sending){pending=true;return}
 sending=true;
 void chatAlerts().catch(e=>report("chat",e)).finally(()=>{
   sending=false;
   if(pending){pending=false;queueChat()}
 })
}
async function chatAlerts(){
 if(!prepared){
  const [table]=await db.$queryRaw<{secured:boolean}[]>`SELECT relrowsecurity AS secured FROM pg_catalog.pg_class WHERE oid=to_regclass('public.cm_chat_alert')`;
  if(!table?.secured)await db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS cm_chat_alert(mid text PRIMARY KEY REFERENCES public."Message"(id) ON DELETE CASCADE, sent timestamptz DEFAULT now())');
    await tx.$executeRawUnsafe("ALTER TABLE cm_chat_alert ENABLE ROW LEVEL SECURITY");
  });
  prepared=true;
 }
 const rows=await db.$queryRaw<{id:string,chat:string,push:string}[]>`
 WITH recent AS (
 SELECT DISTINCT ON (m."conversationId",m."senderId") m.id,m."conversationId" chat,
 CASE WHEN m."senderId"=c."buyerId" THEN c."vendorId" ELSE c."buyerId" END uid
 FROM "Conversation" c JOIN "Message" m ON c.id=m."conversationId"
 WHERE c."lastMessageAt"> (now() AT TIME ZONE 'UTC')-interval '10 minutes'
 AND m."createdAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '10 minutes' AND (now() AT TIME ZONE 'UTC')+interval '2 seconds'
 AND m."deletedAt" IS NULL AND m."createdAt">COALESCE(CASE WHEN m."senderId"=c."buyerId" THEN c."vendorLastReadAt" ELSE c."buyerLastReadAt" END,'-infinity'::timestamp)
 ORDER BY m."conversationId",m."senderId",m."createdAt" DESC)
 SELECT r.id,r.chat,d.push FROM recent r JOIN "User" u ON r.uid=u.id
 JOIN LATERAL (SELECT push FROM cm_device WHERE uid=r.uid AND platform='android' AND push IS NOT NULL ORDER BY seen DESC LIMIT 1) d ON true
 WHERE u."accountSuspendedAt" IS NULL AND NOT EXISTS(SELECT 1 FROM cm_chat_alert a WHERE a.mid=r.id) LIMIT 50`;
 for(let i=0;i<rows.length;i+=6)await Promise.all(rows.slice(i,i+6).map(async row=>{
   if(!await db.$executeRaw`INSERT INTO cm_chat_alert(mid) VALUES(${row.id}) ON CONFLICT DO NOTHING`)return;
   try{
     const result=await sendChecked(row.push,"messages",row.chat);
     if(result.ok){console.info("CM chat push accepted");return}
   }catch(e){report("chat send",e)}
   await db.$executeRaw`DELETE FROM cm_chat_alert WHERE mid=${row.id}`;
 }));
}

async function priceAlerts(){
 await (await import("./community")).prepare();
 const rows=await db.$queryRaw<{uid:string,product:number,push:string}[]>`
 SELECT w.uid,w.product,d.push FROM cm_shops.watch w JOIN cm_shops.sale s ON s.product=w.product
 JOIN "User" u ON u.id=w.uid JOIN LATERAL (SELECT push FROM cm_device WHERE uid=w.uid AND push IS NOT NULL ORDER BY seen DESC LIMIT 1) d ON true
 WHERE u."accountSuspendedAt" IS NULL AND w.alert>now()-interval '15 minutes' AND s.expires>now() LIMIT 50`;
 for(const r of rows){
 if(!await db.$executeRaw`UPDATE cm_shops.watch SET alert=NULL WHERE product=${r.product} AND uid=${r.uid} AND alert IS NOT NULL`)continue;
 await push(r.push,"wishlist").catch(()=>console.warn("Price alert failed"))
 }
}
