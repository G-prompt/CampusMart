"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useAuth} from "./AuthContext";
const base=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/wallet/community";
type Data={following:{name:string,vendor:string}[],bookings:{id:string,slot:string,title:string,party:string,status:string,incoming:boolean}[]};
const btn="rounded-xl border px-4 py-2 text-sm font-bold disabled:opacity-50";
export function Community({vendor,id,service,own,hub}:{vendor?:string,id?:number,service?:boolean,own?:boolean,hub?:boolean}){
 const {user}=useAuth();
 const [available,canBook]=useState(false);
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
 const url="https://campus-mart.com.ng/"+(id?"marketplace/products/"+id:"seller/"+vendor);
 const follows=data?.following.some(f=>f.vendor===vendor);
 const mine=user?.id===vendor||own;
 return <div className="my-3 space-y-3 text-sm">
 {hub&&<>
 <header className="flex items-center justify-between"><h1 className="text-2xl font-black">Service bookings</h1>{user&&<button aria-label="Refresh bookings" className="rounded-full border px-3 py-2 text-lg" disabled={busy} onClick={()=>sync()}>↻</button>}</header>
 {(!user||data&&!data.bookings.length)&&<div className="my-5 rounded-3xl border border-current/10 p-7 text-center">
 <svg className="mx-auto mb-4" width="88" height="80" viewBox="0 0 88 80" fill="none"><circle cx="44" cy="40" r="39" fill="#fff0c7"/><rect x="18" y="18" width="52" height="46" rx="9" fill="white" stroke="#651f39" strokeWidth="3"/><path d="M18 32H70M30 13V23M58 13V23M34 46L41 53L55 40" stroke="#651f39" strokeWidth="4" strokeLinecap="round"/></svg>
 <h2 className="text-lg font-bold">{user?"No bookings yet":"Sign in to see your bookings"}</h2><p className="mt-2 mb-5 opacity-75">Your appointment requests and confirmations will appear here.</p>
 <Link className="inline-block rounded-xl bg-[#ffcf42] px-5 py-3 font-bold text-black" href="/marketplace/services">Explore services</Link></div>}
 {data?.bookings.map(b=><article className="space-y-2 rounded-2xl border border-current/10 p-4" key={b.id}><div className="flex items-start justify-between gap-3"><div><strong className="text-base">{b.title}</strong><p className="opacity-70">{b.incoming?"From":"With"} {b.party}</p></div><span className="rounded-full bg-[#fff0c7] px-3 py-1 text-xs font-bold capitalize text-[#581d34]">{b.status}</span></div><p className="font-semibold">{new Date(b.slot).toLocaleString(undefined,{weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</p>
 {Date.parse(b.slot)>Date.now()&&(["pending","confirmed"].includes(b.status))&&<div className="flex gap-2">{(b.incoming&&b.status==="pending"?["confirmed","declined"]:["cancelled"]).map(a=><button className={btn} key={a} disabled={busy} onClick={()=>sync({action:a,booking:b.id})}>{a==="confirmed"?"Accept":a==="declined"?"Decline":"Cancel booking"}</button>)}</div>}</article>)}
 </>}
 {vendor&&<div className="flex flex-wrap gap-2">
 {user&&!mine&&<button className={btn} disabled={!data||busy} onClick={()=>sync({action:follows?"unfollow":"follow",vendor})}>{follows?"Following ✓":"Follow shop"}</button>}
 <button className={btn} aria-expanded={qr} onClick={()=>show(!qr)}>Share</button>
 {service&&user&&<Link className={btn} href="/community">Bookings</Link>}</div>}
 {qr&&vendor&&<div className="flex flex-wrap gap-2 rounded-2xl border p-3">
 <a className={btn} href={"https://wa.me/?text="+encodeURIComponent(url)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
 <button className={btn} onClick={async()=>{try{await navigator.clipboard.writeText(url);say("Link copied")}catch{say(url)}}}>Copy link</button>
 {typeof navigator!=="undefined"&&typeof navigator.share==="function"&&<button className={btn} onClick={()=>navigator.share({title:"CampusMart",url}).catch(()=>{})}>More apps</button>}
 <details className="w-full"><summary className="cursor-pointer p-2 font-bold">Shop QR code</summary><img className="mx-auto w-48" alt="Scan to open this shop" src={base+"/qr/"+vendor}/></details></div>}
 {service&&id&&<Schedule key={id} available={canBook} id={id} mine={!!mine} save={sync} busy={busy}/>}
 {id&&user&&((service&&available&&!mine)||(!service&&mine))&&<details className="rounded-2xl border p-4"><summary className="cursor-pointer font-bold">{service?"Request a service booking":"Manage flash sale"}</summary>
 <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(service&&new Date(String(f.get("slot"))).getMinutes()%30!==0){say("Select a time ending in :00 or :30.");return}const ok=await sync(service?{action:"book",product:id,slot:new Date(String(f.get("slot"))).toISOString()}:{action:"sale",product:id,price:Number(f.get("price")),hours:Number(f.get("hours"))});if(ok&&!service)location.reload()}}>
 {service?<><label>Preferred local time, on the hour or half-hour<input className="block rounded-lg border bg-transparent p-2" required type="datetime-local" step={1800} name="slot"/></label><p>The seller confirms availability. No payment is taken.</p></>:<><input className={btn} aria-label="Sale price" placeholder="Sale price in naira" required type="number" min={1} name="price"/><select className={btn} name="hours">{[1,6,12,24,48].map(h=><option key={h} value={h}>{h} h</option>)}</select></>}
 <button className={btn+" bg-amber-400 text-black"} disabled={busy}>{service?"Send request":"Start sale"}</button>
 {!service&&<button type="button" disabled={busy} className={btn} onClick={async()=>{if(await sync({action:"end",product:id}))location.reload()}}>End sale</button>}</form></details>}
 <p role="status">{note}</p></div>
}

type Plan={days:number[],start:number,end:number,minutes:number,max:number|null,portfolio:string,open:boolean}
const week=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function Schedule({id,mine,save,busy,available}:{available:(v:boolean)=>void,id:number,mine:boolean,save:(o:object)=>Promise<unknown>,busy:boolean}){
 const [info,set]=useState<{plan:Plan|null,price:number}>(),[error,fail]=useState(false)
 useEffect(()=>{let live=true;available(false);fetch(base+"/schedule/"+id,{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(x=>{if(live){set(x);available(x.plan?.open!==false)}}).catch(()=>{if(live)fail(true)});return ()=>{live=false}},[id,available])
 if(!info)return <p>{error?"Couldn’t load availability.":"Checking availability…"}</p>
 const c=info.plan;
 return <section className="space-y-2 rounded-2xl border p-4">
 <strong>From ₦{info.price.toLocaleString()}{c?.max?" – ₦"+c.max.toLocaleString():""}</strong>
 {c&&<><p>{c.open?c.days.map(x=>week[x]).join(", ")+" · "+c.start+":00 – "+c.end+":00 WAT":"Appointments paused"} · {c.minutes} min</p>{c.portfolio&&<a className="font-bold underline" target="_blank" rel="noopener noreferrer" href={c.portfolio}>View portfolio</a>}</>}
 {mine&&<details><summary className="cursor-pointer py-2 font-bold">Edit availability</summary>
 <form className="grid gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);
 const plan={open:f.has("open"),days:f.getAll("day").map(Number),start:Number(f.get("start")),end:Number(f.get("end")),minutes:Number(f.get("minutes")),max:Number(f.get("max"))||null,portfolio:String(f.get("portfolio")).trim()};
 if(await save({action:"schedule",product:id,plan}))set({...info,plan})}}>
 <label><input type="checkbox" name="open" defaultChecked={c?.open??true}/> Accept appointments</label>
 <div className="flex flex-wrap gap-3">{week.map((d,i)=><label key={d}><input type="checkbox" name="day" defaultChecked={c?c.days.includes(i):i>0&&i<6} value={i}/> {d}</label>)}</div>
 {([["start","Opening hour (WAT)",c?.start??9],["end","Closing hour (WAT)",c?.end??17],["minutes","Estimated minutes",c?.minutes??30],["max","Maximum price (optional)",c?.max??""]] as const).map(([key,label,val])=><label key={key}>{label}<input className="block w-full rounded-xl border bg-transparent p-2" type="number" required={key!=="max"} step={key==="minutes"?30:1} min={key==="max"?info.price:0} name={key} defaultValue={val}/></label>)}
 <label>Portfolio link<input className="block w-full rounded-xl border bg-transparent p-2" type="url" placeholder="https://" name="portfolio" defaultValue={c?.portfolio||""}/></label>
 <button className={btn} disabled={busy}>Save availability</button></form></details>}
 </section>
}
