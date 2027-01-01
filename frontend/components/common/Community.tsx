"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useAuth} from "./AuthContext";
const base=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/wallet/community";
type Data={following:{name:string,vendor:string}[],bookings:{id:string,slot:string,title:string,party:string,status:string,incoming:boolean}[]};
const btn="rounded-xl border px-4 py-2 text-sm font-bold disabled:opacity-50";
export function Community({vendor,id,service,own,hub}:{vendor?:string,id?:number,service?:boolean,own?:boolean,hub?:boolean}){
 const {user}=useAuth();
 const [data,setData]=useState<Data>(),[note,say]=useState(""),[busy,setBusy]=useState(false),[qr,show]=useState(false);
 async function sync(body?:object){
 setBusy(true);say("");
 try{
 const headers={Authorization:"Bearer "+localStorage.getItem("campusmart-token"),"Content-Type":"application/json"};
 if(body){
 const r=await fetch(base,{method:"POST",headers,body:JSON.stringify(body)});
 if(!r.ok)throw Error((await r.json()).message||"Could not save.");
 say("Saved");
 }
 const r=await fetch(base,{headers,cache:"no-store"});
 if(!r.ok)throw Error("Could not refresh. Please retry.");
 setData(await r.json());return true
 }catch(e){say(e instanceof Error?e.message:"Please retry.")}finally{setBusy(false)}
 }
 useEffect(()=>{setData(undefined);if(user?.id)void sync()},[user?.id]);
 const follows=data?.following.some(f=>f.vendor===vendor);
 const mine=user?.id===vendor||own;
 return <div className="my-3 space-y-3 text-sm">
 {hub&&<><h1 className="text-2xl font-black">Following</h1>
 {!user&&<p>Sign in to see your shops and bookings.</p>}
 <div className="flex flex-wrap gap-2">{data?.following.map(f=><Link className={btn} key={f.vendor} href={"/seller/"+f.vendor}>{f.name}</Link>)}{data&&!data.following.length&&"Follow a shop to find it here."}</div>
 <h2 className="text-xl font-black">Service bookings</h2>
 {data&&!data.bookings.length&&"No bookings yet."}
 {data?.bookings.map(b=><article className="space-y-2 rounded-2xl border p-4" key={b.id}><strong>{b.title} · {b.party}</strong><p>{new Date(b.slot).toLocaleString()} · {b.incoming?"Received":"Sent"} · {b.status}</p>
 {Date.parse(b.slot)>Date.now()&&(["pending","confirmed"].includes(b.status))&&<div className="flex gap-2">{(b.incoming&&b.status==="pending"?["confirmed","declined"]:["cancelled"]).map(a=><button className={btn} key={a} disabled={busy} onClick={()=>sync({action:a,booking:b.id})}>{a==="confirmed"?"Accept":a==="declined"?"Decline":"Cancel booking"}</button>)}</div>}</article>)}
 {user&&<button className={btn} disabled={busy} onClick={()=>sync()}>Refresh</button>}</>}
 {vendor&&<div className="flex flex-wrap gap-2">
 {user&&!mine&&<button className={btn} disabled={!data||busy} onClick={()=>sync({action:follows?"unfollow":"follow",vendor})}>{follows?"Following ✓":"Follow shop"}</button>}
 <button className={btn} onClick={()=>show(!qr)}>Shop QR</button>
 {user&&<Link className={btn} href="/community">My shops & bookings</Link>}</div>}
 {qr&&vendor&&<div className="rounded-2xl border p-3 text-center"><img className="mx-auto w-48" alt="Scan to open this shop" src={base+"/qr/"+vendor}/><button className={btn} onClick={async()=>{try{const url="https://campus-mart.com.ng/seller/"+vendor;const file=new File([await (await fetch(base+"/qr/"+vendor)).blob()],"CampusMart.png",{type:"image/png"});if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file],text:url});else{const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}}catch{say("Sharing cancelled.")}}}>Share or download QR</button></div>}
 {id&&user&&((service&&!mine)||(!service&&mine))&&<details className="rounded-2xl border p-4"><summary className="cursor-pointer font-bold">{service?"Request a service booking":"Manage flash sale"}</summary>
 <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const ok=await sync(service?{action:"book",product:id,slot:new Date(String(f.get("slot"))).toISOString()}:{action:"sale",product:id,price:Number(f.get("price")),hours:Number(f.get("hours"))});if(ok&&!service)location.reload()}}>
 {service?<><label>Preferred local time, on the hour or half-hour<input className="block rounded-lg border bg-transparent p-2" required type="datetime-local" step={1800} name="slot"/></label><p>The seller confirms availability. No payment is taken.</p></>:<><input className={btn} aria-label="Sale price" placeholder="Sale price in naira" required type="number" min={1} name="price"/><select className={btn} name="hours">{[1,6,12,24,48].map(h=><option key={h} value={h}>{h} h</option>)}</select></>}
 <button className={btn+" bg-amber-400 text-black"} disabled={busy}>{service?"Send request":"Start sale"}</button>
 {!service&&<button type="button" disabled={busy} className={btn} onClick={async()=>{if(await sync({action:"end",product:id}))location.reload()}}>End sale</button>}</form></details>}
 <p role="status">{note}</p></div>
}
