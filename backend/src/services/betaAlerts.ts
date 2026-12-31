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
  if(!ready())return res.sendStatus(204);
  const id=req.user.id,platform=req.body?.platform,token=req.body?.token;
  if(!["android","web"].includes(platform)||typeof platform!=="string")return res.sendStatus(400);
  const key=hash(req.headers.authorization||"");
  try{
    if(req.body.logout===true){
      await db.$executeRaw`DELETE FROM cm_device WHERE uid=${id} AND session=${key} AND platform=${platform}`;
    }else{
      const push=platform==="android"&&typeof token==="string"&&token.length>40&&token.length<=4096?token:null;
      await db.$executeRaw`INSERT INTO cm_device(uid,session,platform,push) VALUES(${id},${key},${platform},${push})
      ON CONFLICT(uid,session,platform) DO UPDATE SET seen=now(),push=excluded.push`;
    }
    return res.sendStatus(204);
  }catch{return res.sendStatus(503)}
}
let bearer="",until=0;
async function push(token:string){
  const service=JSON.parse(env.CM_FCM_SERVICE_ACCOUNT!);
  if(Date.now()>=until){
    const assertion=jwt.sign({scope:"https://www.googleapis.com/auth/firebase.messaging"},service.private_key,{algorithm:"RS256",issuer:service.client_email,audience:"https://oauth2.googleapis.com/token",expiresIn:3600});
    const auth=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(8000)});
    if(!auth.ok)throw Error();
    bearer=(await auth.json() as any).access_token;
    until=Date.now()+3000000;
  }
  return fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(service.project_id)+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({message:{token,notification:{title:"CampusMart",body:"You have an unread update. Open your inbox."},android:{ttl:"300s"}}})});
}
let running=false;
export async function dispatch(){
  if(!ready()||running)return;
  running=true;
  try{
    await db.$executeRaw`DELETE FROM cm_device WHERE seen < now()-interval '7 days'`;
    const rows=await db.$queryRaw<{id:string;uid:string;push:string|null;wa:boolean}[]>`
      SELECT n.id,n."userId" uid,d.push,n."createdAt"<(now() AT TIME ZONE 'UTC')-interval '10 minutes' wa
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
        const result=r.wa?await fetch("https://graph.facebook.com/"+env.CM_GRAPH_VERSION+"/"+encodeURIComponent(env.CM_WA_SENDER!)+"/messages",{method:"POST",headers:{Authorization:"Bearer "+env.CM_WA_TOKEN,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({messaging_product:"whatsapp",to:number(r.uid),type:"template",template:{name:env.CM_WA_TEMPLATE,language:{code:env.CM_WA_LANGUAGE||"en_US"}}})}):await push(r.push!);
        if(!result.ok)console.warn("Alert provider declined request",result.status);
      }catch{console.warn("Alert attempt failed")}
    }
  }catch{console.warn("Check CampusMart alert tables and settings")}finally{running=false}
}
