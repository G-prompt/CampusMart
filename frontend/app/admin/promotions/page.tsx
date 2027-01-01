"use client";
import {useState,useEffect} from "react";
import AdminShell from "@/components/admin/AdminShell";
type Campaign={code:string,active:boolean,discount:number,capacity:number,per_user:number,expires:string,campus:string,first_only:boolean,used:number,tests:number};
export default function Page(){
 const [rows,setRows]=useState<Campaign[]>([]),[campuses,setCampuses]=useState<{id:string,name:string}[]>([]),[busy,lock]=useState(false),[error,say]=useState("");
 async function sync(data?:object){
 lock(true);say("");
 try{
 const url=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/wallet/promotions";
 const headers={Authorization:"Bearer "+localStorage.getItem("campusmart-admin-token"),"Content-Type":"application/json"};
 if(data){const r=await fetch(url,{method:"POST",headers,body:JSON.stringify(data)});if(!r.ok)throw Error((await r.json()).message||"Unable to save.")}
 const r=await fetch(url,{headers,cache:"no-store"});if(!r.ok)throw Error("Unable to load promotions. Super admin access required.");
 const d=await r.json();setRows(d.items);setCampuses(d.campuses);return true
 }catch(e){say(e instanceof Error?e.message:"Retry shortly.");return false}finally{lock(false)}
 }
 useEffect(()=>{void sync()},[]);
 const field="block mt-1 rounded-xl border p-3 w-full bg-transparent";
 return <AdminShell title="Promotions"><section className="space-y-5">
 <h2 className="text-xl font-black">Checkout promo codes</h2>
 <p>Discount the ₦100 CampusMart fee once per order. A ₦50 reduction is 50% off. Test orders have separate limits.</p>
 <form className="grid gap-4 rounded-2xl border p-5 text-sm font-bold sm:grid-cols-2 lg:grid-cols-3" onSubmit={async e=>{
 e.preventDefault();const f=e.currentTarget,d=new FormData(f);
 if(await sync({code:d.get("code"),discount:Number(d.get("discount")),capacity:Number(d.get("capacity")),per_user:Number(d.get("per_user")),expires:new Date(String(d.get("expires"))).toISOString(),campus:d.get("campus"),first_only:d.has("first")}))f.reset()
 }}>
 <label>Code<input required name="code" className={field+" uppercase"} pattern="[a-zA-Z0-9_\-]{3,24}" placeholder="CAMPUS50"/></label>
 <label>Discount in naira<input required name="discount" className={field} type="number" min={1} max={100} defaultValue={50}/></label>
 <label>Expires in your local time<input required name="expires" type="datetime-local" className={field}/></label>
 <label>Total uses<input required type="number" name="capacity" min={1} max={1000000} defaultValue={100} className={field}/></label>
 <label>Uses per buyer<input required type="number" name="per_user" min={1} defaultValue={1} className={field}/></label>
 <label>Campus<select name="campus" className={field}><option value="">All campuses</option>{campuses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label><input type="checkbox" name="first"/> First order only</label>
 <button disabled={busy} className="rounded-xl bg-amber-400 p-3 text-black disabled:opacity-50">{busy?"Updating…":"Create promo code"}</button></form>
 <div role="status">{error}</div>
 <div className="grid gap-3 md:grid-cols-2">{rows.map(c=><article key={c.code} className="rounded-2xl border p-5 space-y-2">
 <strong>{c.code} · ₦{c.discount} off</strong>
 <p>{campuses.find(u=>u.id===c.campus)?.name||"All campuses"} · {c.first_only?"First order only":c.per_user+" per buyer"}</p>
 <p>{c.used} of {c.capacity} used · ₦{c.used*c.discount} redeemed · ₦{(c.capacity-c.used)*c.discount} remaining</p>
 <p>{c.tests} test uses · {new Date(c.expires).toLocaleString()}</p>
 {Date.parse(c.expires)<=Date.now()?"Expired":<button className="font-bold underline" disabled={busy} onClick={()=>sync({code:c.code,active:!c.active})}>{c.active?"Pause":"Resume"}</button>}</article>)}</div></section></AdminShell>
}
