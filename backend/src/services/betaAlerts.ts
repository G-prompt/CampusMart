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
  const raw=hash(req.headers.authorization||""), rich="r:"+raw;
  const key=req.body.rich===true&&platform==="android"?rich:raw;
  try{
    if(req.body.logout===true){
      await db.$executeRaw`DELETE FROM cm_device WHERE uid=${id} AND session IN (${raw},${rich}) AND platform=${platform}`;
    }else{
      const push=platform==="android"&&typeof token==="string"&&token.length>40&&token.length<=4096?token:null;
      await db.$transaction(async tx=>{
      await tx.$executeRaw`DELETE FROM cm_device WHERE uid=${id} AND session IN (${raw},${rich}) AND session<>${key} AND platform=${platform}`;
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
async function push(token:string,target:string,chat="",validate=false,session="",extra:Record<string,string>={}){
  const service=JSON.parse(env.CM_FCM_SERVICE_ACCOUNT!);
  if(Date.now()>=until){
    const assertion=jwt.sign({scope:"https://www.googleapis.com/auth/firebase.messaging"},service.private_key,{algorithm:"RS256",issuer:service.client_email,audience:"https://oauth2.googleapis.com/token",expiresIn:3600});
    const auth=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(8000)});
    if(!auth.ok){console.warn("CM Firebase OAuth HTTP",auth.status);throw Error();}
    bearer=(await auth.json() as any).access_token;
    until=Date.now()+3000000;
  }
  const advanced=session.startsWith("r:");
  const body=target==="wishlist"?"A saved item is on flash sale.":chat?"You have a new message.":target==="orders"||target==="seller"?"Your order has an update.":"You have a CampusMart update.";
  const message={token,data:{cm_target:target,cm_chat:chat,...(advanced?{binding:session.slice(2),body,...extra}:{})},
    notification:advanced?undefined:{title:"CampusMart",body},android:{ttl:"300s",priority:"HIGH",notification:advanced?undefined:{channel_id:"campus_chime_1",sound:"campus_pop",tag:chat||target}}};
  return fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(service.project_id)+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({validate_only:validate,message})});
}
let running=false;
export async function dispatch(){
  if(!ready()||running)return;
  running=true;
  try{
    if(prepared)await db.$executeRaw`DELETE FROM cm_chat_alert WHERE sent<now()-interval '1 day'`;
    await db.$executeRaw`DELETE FROM cm_device WHERE seen < now()-interval '7 days'`;
    queueChat();
    await communityAlerts().catch(e=>report("shop digest",e));
    const rows=await db.$queryRaw<{id:string;uid:string;session:string;title:string;push:string|null;wa:boolean;target:string}[]>`
      SELECT n.id,n.title,d.session,CASE WHEN n.type='order_received' THEN 'seller' WHEN n."orderId" IS NOT NULL THEN 'orders' ELSE 'updates' END AS target,n."userId" uid,d.push,n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes' wa
      FROM "Notification" n JOIN "User" u ON u.id=n."userId"
      LEFT JOIN LATERAL (SELECT push,session FROM cm_device WHERE uid=u.id AND push IS NOT NULL ORDER BY seen DESC LIMIT 1) d ON true
      WHERE n.type::text !~* '(promo|marketing|campaign)' AND u."accountSuspendedAt" IS NULL AND n."readAt" IS NULL
        AND n."createdAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '30 minutes' AND (now() AT TIME ZONE 'UTC')-interval '15 seconds'
        AND (d.session LIKE 'r:%' AND n."createdAt">=(now() AT TIME ZONE 'UTC')-interval '10 minutes' OR NOT EXISTS(SELECT 1 FROM cm_device WHERE uid=u.id AND seen>now()-interval '70 seconds'))
        AND ((n."createdAt">=(now() AT TIME ZONE 'UTC')-interval '10 minutes' AND d.push IS NOT NULL)
        OR (n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes' AND n.type IN ('order_received','order_ready','order_cancelled') AND EXISTS(SELECT 1 FROM cm_optin WHERE uid=u.id AND allowed)))
        AND NOT EXISTS(SELECT 1 FROM cm_sent WHERE nid=n.id AND wa=(n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes'))
      ORDER BY n."createdAt" DESC LIMIT 100`;
    for(const r of rows){
      if(r.wa?!whatsapp(r.uid):!env.CM_FCM_SERVICE_ACCOUNT)continue;
      const binding=hash(number(r.uid));
      const claimed=await db.$executeRaw`INSERT INTO cm_sent(nid,wa) SELECT id,${r.wa} FROM "Notification" WHERE id=${r.id} AND "readAt" IS NULL
        AND (${!r.wa&&r.session?.startsWith('r:')===true} OR NOT EXISTS(SELECT 1 FROM cm_device WHERE uid=${r.uid} AND seen>now()-interval '70 seconds'))
        AND (NOT ${r.wa} OR EXISTS(SELECT 1 FROM cm_optin WHERE uid=${r.uid} AND binding=${binding} AND allowed AND changed<("Notification"."createdAt" AT TIME ZONE 'UTC'))) ON CONFLICT DO NOTHING`;
      if(!claimed)continue;
      try{
        const result=r.wa?await fetch("https://graph.facebook.com/"+env.CM_GRAPH_VERSION+"/"+encodeURIComponent(env.CM_WA_SENDER!)+"/messages",{method:"POST",headers:{Authorization:"Bearer "+env.CM_WA_TOKEN,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({messaging_product:"whatsapp",to:number(r.uid),type:"template",template:{name:env.CM_WA_TEMPLATE,language:{code:env.CM_WA_LANGUAGE||"en_US"}}})}):await push(r.push!,r.target,"",false,r.session,{title:r.title,mid:r.id});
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
async function sendChecked(token:string,target:string,chat:string,validate=false,session="",extra:Record<string,string>={}){
 const response=await push(token,target,chat,validate,session,extra);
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
// Keep the alert preview short and pack the newest unread texts into a bounded data payload.
type ChatText={id:string,body:string,createdAt:string,senderId:string};
function chatData(row:{id:string,who:string,preview:string,unread:number,texts:ChatText[]}):Record<string,string>{
 const trim=(s:string,n:number)=>Array.from(s).slice(0,n).join("");
 const extra={mid:row.id,unread:String(row.unread),title:trim(row.who,70),body:trim(row.preview||"New message",150)};
 const batch:ChatText[]=[];
 const fits=(items:ChatText[])=>Buffer.byteLength(JSON.stringify({...extra,batch:JSON.stringify(items)}),"utf8")<=3200;
 for(const text of row.texts){
   if(fits([text,...batch])){batch.unshift(text);continue}
   if(!batch.length){
     let length=Array.from(text.body).length;
     while(length>0){
       length=Math.floor(length*0.8);
       const short={...text,body:trim(text.body,length)+"…"};
       if(fits([short])){batch.push(short);break}
     }
   }
   break;
 }
 return {...extra,batch:JSON.stringify(batch)};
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
 const rows=await db.$queryRaw<{id:string,chat:string,push:string,session:string,who:string,preview:string,unread:number,texts:ChatText[]}[]>`
 WITH recent AS (
 SELECT DISTINCT ON (m."conversationId",m."senderId") m.id,m."conversationId" chat,
 (count(*) OVER (PARTITION BY m."conversationId",m."senderId"))::int unread,
 CASE WHEN m."senderId"=c."buyerId" THEN c."vendorId" ELSE c."buyerId" END uid
 FROM "Conversation" c JOIN "Message" m ON c.id=m."conversationId"
 WHERE c."lastMessageAt"> (now() AT TIME ZONE 'UTC')-interval '10 minutes'
 AND m."createdAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '10 minutes' AND (now() AT TIME ZONE 'UTC')+interval '2 seconds'
 AND m."deletedAt" IS NULL AND m."createdAt">COALESCE(CASE WHEN m."senderId"=c."buyerId" THEN c."vendorLastReadAt" ELSE c."buyerLastReadAt" END,'-infinity'::timestamp)
 ORDER BY m."conversationId",m."senderId",m."createdAt" DESC,m.id DESC)
 SELECT r.id,r.chat,r.unread,d.push,d.session,COALESCE(NULLIF(v."businessName",''),sender.name,'New message') who,left(msg.body,150) preview,
 (SELECT json_agg(x ORDER BY x."createdAt" DESC,x.id DESC) FROM (
   SELECT m.id,left(m.body,3201) body,m."senderId",
      to_char(m."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
   FROM "Message" m WHERE m."conversationId"=r.chat AND m."senderId"=msg."senderId"
   AND m."deletedAt" IS NULL AND (m."createdAt",m.id)<=(msg."createdAt",msg.id)
   AND m."createdAt">=(now() AT TIME ZONE 'UTC')-interval '10 minutes'
   ORDER BY m."createdAt" DESC,m.id DESC LIMIT LEAST(r.unread,8)
 ) x) texts FROM recent r
 JOIN "Message" msg ON msg.id=r.id JOIN "User" sender ON sender.id=msg."senderId"
 LEFT JOIN "VendorProfile" v ON v."userId"=sender.id JOIN "User" u ON r.uid=u.id
 JOIN LATERAL (SELECT push,session FROM cm_device WHERE uid=r.uid AND platform='android' AND push IS NOT NULL ORDER BY seen DESC LIMIT 1) d ON true
 WHERE u."accountSuspendedAt" IS NULL AND NOT EXISTS(SELECT 1 FROM cm_chat_alert a WHERE a.mid=r.id) LIMIT 50`;
 for(let i=0;i<rows.length;i+=6)await Promise.all(rows.slice(i,i+6).map(async row=>{
   if(!await db.$executeRaw`INSERT INTO cm_chat_alert(mid) VALUES(${row.id}) ON CONFLICT DO NOTHING`)return;
   try{
     const result=await sendChecked(row.push,"messages",row.chat,false,row.session,chatData(row));
     if(result.ok){console.info("CM chat push accepted");return}
   }catch(e){report("chat send",e)}
   await db.$executeRaw`DELETE FROM cm_chat_alert WHERE mid=${row.id}`;
 }));
}


async function communityAlerts(){
 await (await import("./community")).prepare();
 await db.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,stamp,pending)
 SELECT DISTINCT ON (c.id,m."senderId") CASE WHEN m."senderId"=c."buyerId" THEN c."vendorId" ELSE c."buyerId" END,
 'chat:'||c.id,'chat',COALESCE(NULLIF(v."businessName",''),u.name,'New message'),'Sent you a message',m."createdAt" AT TIME ZONE 'UTC',false
 FROM "Conversation" c JOIN "Message" m ON m."conversationId"=c.id JOIN "User" u ON u.id=m."senderId"
 LEFT JOIN "VendorProfile" v ON v."userId"=u.id
 WHERE c."lastMessageAt">(now() AT TIME ZONE 'UTC')-interval '10 minutes' AND m."createdAt">(now() AT TIME ZONE 'UTC')-interval '10 minutes'
 AND m."deletedAt" IS NULL AND m."createdAt">COALESCE(CASE WHEN m."senderId"=c."buyerId" THEN c."vendorLastReadAt" ELSE c."buyerLastReadAt" END,'-infinity'::timestamp)
 ORDER BY c.id,m."senderId",m."createdAt" DESC
 ON CONFLICT(uid,k) DO UPDATE SET stamp=excluded.stamp,title=excluded.title,seen=false WHERE inbox.stamp<excluded.stamp`;
 await db.$executeRaw`UPDATE cm_shops.inbox i SET seen=true FROM "Conversation" c
 WHERE i.kind='chat' AND NOT i.seen AND i.k='chat:'||c.id AND (i.stamp AT TIME ZONE 'UTC')<=CASE WHEN i.uid=c."buyerId" THEN c."buyerLastReadAt" ELSE c."vendorLastReadAt" END`;
 await db.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,stamp,pending)
 SELECT e."userId",'entry:'||e.id,'wallet',CASE WHEN e.kind ~* '(fund|credit|refund|settlement)' THEN 'Wallet credit' ELSE 'Wallet activity' END,
 'Open your wallet to review the transaction.',e."createdAt" AT TIME ZONE 'UTC',true FROM "LiveEntry" e
 WHERE e."createdAt">(now() AT TIME ZONE 'UTC')-interval '10 minutes' ON CONFLICT DO NOTHING`.catch(e=>report("wallet updates",e));
 await db.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,stamp,pending)
 SELECT w."userId",'security:pin','security','Wallet security','Your wallet PIN was set or changed.',w."pinSetAt" AT TIME ZONE 'UTC',true FROM "WalletSecurity" w
 WHERE w."pinSetAt">(now() AT TIME ZONE 'UTC')-interval '10 minutes'
 ON CONFLICT(uid,k) DO UPDATE SET stamp=excluded.stamp,seen=false,pending=true WHERE inbox.stamp<excluded.stamp`.catch(e=>report("security updates",e));
 await db.$executeRaw`DELETE FROM cm_shops.inbox WHERE stamp<now()-interval '30 days'`;
 await db.$executeRaw`INSERT INTO cm_shops.inbox(uid,k,kind,title,body,stamp,vendor,image,pending)
 SELECT f.buyer,'shop:'||f.vendor,'shop',v."businessName",count(*)::text||CASE WHEN count(*)=1 THEN ' new listing' ELSE ' new listings' END,
 max(p."createdAt") AT TIME ZONE 'UTC',f.vendor,(array_agg(p.images[1] ORDER BY p."createdAt" DESC))[1],f.mode='all'
 FROM cm_shops.follow f JOIN "Product" p ON p."vendorId"=f.vendor JOIN "VendorProfile" v ON v."userId"=f.vendor
 JOIN "User" seller ON seller.id=f.vendor
 WHERE f.mode<>'silent' AND seller."accountSuspendedAt" IS NULL AND NOT p."isArchived" AND p."moderationHiddenAt" IS NULL
 AND p."createdAt">(greatest(f.since,now()-interval '24 hours') AT TIME ZONE 'UTC')
 GROUP BY f.buyer,f.vendor,v."businessName",f.mode
 ON CONFLICT(uid,k) DO UPDATE SET stamp=excluded.stamp,title=excluded.title,body=excluded.body,image=excluded.image,pending=excluded.pending,seen=false
 WHERE inbox.stamp<excluded.stamp`;
 if(!env.CM_FCM_SERVICE_ACCOUNT)return;
 const rows=await db.$queryRaw<{uid:string,k:string,kind:string,title:string,push:string,session:string,stamp:Date}[]>`
 SELECT i.uid,i.k,i.kind,i.title,d.push,d.session,i.stamp FROM cm_shops.inbox i
 JOIN "User" u ON u.id=i.uid JOIN LATERAL (SELECT push,session FROM cm_device WHERE uid=i.uid AND push IS NOT NULL ORDER BY seen DESC LIMIT 1) d ON true
 WHERE i.pending AND NOT i.seen AND i.stamp>now()-interval '15 minutes' AND u."accountSuspendedAt" IS NULL
 AND (i.kind<>'shop' OR (i.stamp<now()-interval '45 seconds' AND (i.lastpush IS NULL OR i.lastpush<now()-interval '10 minutes') AND EXISTS(SELECT 1 FROM cm_shops.follow f WHERE f.buyer=i.uid AND f.vendor=i.vendor AND f.mode='all')))
 ORDER BY i.stamp LIMIT 60`;
 for(const r of rows){
   if(!await db.$executeRaw`UPDATE cm_shops.inbox SET pending=false,lastpush=now() WHERE uid=${r.uid} AND k=${r.k} AND date_trunc('milliseconds',stamp)=${r.stamp} AND pending AND NOT seen`)continue;
   const target=r.kind==='sale'?'wishlist':r.kind==='booking'&&r.session.startsWith('r:')?'bookings':r.kind==='wallet'||r.kind==='security'?'wallet':'updates';
   await sendChecked(r.push,target,"",false,r.session,{title:r.title,mid:r.k,body:r.kind==='shop'?'New listings from a shop you follow':r.kind==='booking'?'Your booking has an update':target==='wallet'?'Open CampusMart to review your wallet':'A saved item is on sale'}).catch(e=>report('inbox',e));
 }
}
