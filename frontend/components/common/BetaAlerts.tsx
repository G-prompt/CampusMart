"use client";
import {useEffect,useState} from "react";
const base=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/notifications/";
async function call(path:string,body?:object){
 const token=localStorage.getItem("campusmart-token");
 if(!token)return;
 const res=await fetch(base+path,{method:body?"POST":"GET",cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:body?JSON.stringify(body):undefined});
 if(!res.ok)throw Error();
 if(res.status!==204&&localStorage.getItem("campusmart-token")===token)return res.json();
}
export function Presence(){
 useEffect(()=>{
   const send=()=>{if(document.visibilityState==="visible"&&!location.pathname.startsWith("/admin"))void call("presence",{platform:"web"}).catch(()=>{})};
   send();const timer=setInterval(send,45000);document.addEventListener("visibilitychange",send);
   return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",send)};
 },[]);
 return null;
}
type Choice={available:boolean;enabled:boolean;binding:string;end:string;whatsapp:boolean};
export function WhatsAppChoice(){
 const [choice,set]=useState<Choice>(),[busy,wait]=useState(false),[status,note]=useState("");
 useEffect(()=>{void call("preferences").then(set).catch(()=>{})},[]);
 if(!choice?.enabled||(!choice.available&&!choice.whatsapp))return null;
 return <div className="my-3 rounded-xl border p-3 text-sm">
 <label className="flex items-center justify-between gap-4"><strong>WhatsApp order reminders · ••••{choice.end}</strong>
 <input type="checkbox" checked={choice.whatsapp} disabled={busy} onChange={async e=>{
 const whatsapp=e.target.checked;wait(true);note("");
 try{set(await call("preferences",{whatsapp,binding:choice.binding}));note("Saved across devices.")}
 catch{note("Couldn’t save. Please try again.")}finally{wait(false)}
 }}/></label>
 <p>Send a reminder for new, ready or cancelled orders still unread after 10 minutes while I’m away. Turn this off anytime.</p>
 <span role="status">{status}</span></div>
}
