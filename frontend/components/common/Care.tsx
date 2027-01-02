"use client"
import {useEffect,useRef,useState} from "react"
import Link from "next/link"
import {usePathname} from "next/navigation"
import {useAuth} from "./AuthContext"
const topics:Record<string,string>={"Orders": "Open My orders, select your order and message the seller about pickup. Keep your handoff code private until you have checked the item. Include the order number below if you need help.", "Payments": "Check Wallet and your transaction history. If a debit is missing, send the reference, amount and time. Never send your PIN, OTP or full card details.", "Selling": "Open Dashboard and check your verification status. For a hidden listing, include its title and any message you received.", "Verification": "Open Settings and check Student verification. If more evidence is needed, follow the reviewer’s instructions there.", "Shop name": "Enter the exact new shop name and attach proof linking you to the business, such as a registration document. Cover unrelated details.", "Personal name": "Enter the correct name as printed on your student ID or another valid document. Attach the relevant image and cover unrelated details.", "Safety": "Stop the transaction and keep the messages. Include the shop name, listing and what happened. Do not share handoff codes or passwords.", "Messages": "Check your connection, allow notifications and open Settings to check the push connection. Include your phone model and the time of the missing alert.", "Account": "Use Forgot password on the sign-in screen. If you suspect someone else has access, reset your password and report it here.", "Technical": "Include your device, the screen you were on and what happened. Remove private information from screenshots.", "Other": "Tell us what happened and what you would like help with."}
const base=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/wallet/community"
const desk=base+"/desk"
const token=(staff:boolean)=>(staff?sessionStorage:localStorage).getItem(staff?"campusmart-admin-token":"campusmart-token")
async function api(url:string,staff:boolean,data?:FormData|Record<string,string|boolean>){
 const t=token(staff)
 if(!t)throw Error("Sign in to continue.")
 const form=data instanceof FormData
 const r=await fetch(url,{method:data?"POST":"GET",cache:"no-store",headers:{Authorization:"Bearer "+t,...(data&&!form?{"Content-Type":"application/json"}:{})},body:form?data:data?JSON.stringify(data):undefined})
 if(token(staff)!==t)throw Error("Your session changed.")
 const d=await r.json()
 if(!r.ok)throw Error(d.message||"Please check your access and try again.")
 return d
}
type Ticket={subject?:string|null;allowReplies:boolean;modified:string;id:string;state:string;customer:string;email:string;topic:string;proposed?:string;original?:string;agent?:string;proof:boolean;entries:{id:string;body:string;team:boolean;internal:boolean;sent:string}[]}
type Note={id:string;kind:string;title:string;message:string;seen:boolean}
const primary="rounded-xl bg-[#ffcf42] px-4 py-3 text-sm font-bold text-[#26191c] disabled:opacity-50"
const outline="rounded-xl border border-current/20 px-3 py-2 text-sm font-semibold"
const input="block w-full rounded-xl border border-black/15 bg-white p-3 text-sm text-[#251e22]"
function Modal({children,close}:{children:React.ReactNode;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return ()=>d?.close()},[])
 return <dialog aria-label="CampusMart Support" ref={ref} onCancel={e=>{e.preventDefault();close()}} className="m-auto w-[92vw] max-w-lg rounded-3xl bg-white p-6 text-[#26191c] backdrop:bg-black/60">
 <div className="mb-4 flex items-center justify-between gap-4"><strong className="text-[#631f39]">CampusMart Support</strong><button onClick={close} className={outline}>Close</button></div>{children}</dialog>
}
export function ContactSeller({id}:{id:string}){
 const [open,set]=useState(false),[status,say]=useState(""),[busy,wait]=useState(false)
 return <><button className="ml-1 rounded-lg bg-[#f6ebf0] px-3 py-2 text-xs font-bold text-[#631f39]" type="button" onClick={()=>{set(true);say("")}}>Message</button>
 {open&&<Modal close={()=>set(false)}><form onSubmit={async e=>{
 e.preventDefault();const form=e.currentTarget;wait(true)
 try{await api(desk+"/admin",true,{action:"Message",message:String(new FormData(form).get("message")),recipient:id,subject:String(new FormData(form).get("subject")||""),allowReplies:new FormData(form).has("allowReplies")});say("Sent to the seller’s notifications.");form.reset()}catch(e){say((e as Error).message)}finally{wait(false)}
 }}><label>Subject (optional)<input className={input} name="subject" maxLength={120}/></label><label>Official message<textarea className={input} name="message" rows={5} required maxLength={2000}/></label><label className="mt-3 flex items-center gap-2"><input type="checkbox" name="allowReplies"/> Allow replies</label><p className="text-xs">Leave unchecked for a read-only announcement.</p><p role="status" className="my-3 text-sm">{status}</p><button disabled={busy} className={primary}>Send notification</button></form></Modal>}</>
}
export function CareNotice(){
 const {user}=useAuth(),path=usePathname(),id=user?.id
 const [note,set]=useState<Note|null>(null)
 useEffect(()=>{
   set(null)
   if(!id||path?.startsWith("/admin"))return
   let done=false
   async function check(){
     if(document.hidden||document.querySelector("dialog[open]"))return
     try{
       const d=await api(base+"/inbox",false)
       const n=d.notifications.find((x:Note)=>x.kind==="support"&&!x.seen)
       if(!done&&n&&!document.querySelector("dialog[open]")&&sessionStorage.getItem("care:"+id)!==n.id)set(n)
     }catch{}
   }
   const timer=setInterval(check,45000),start=setTimeout(check,1500)
   document.addEventListener("visibilitychange",check)
   return ()=>{done=true;clearInterval(timer);clearTimeout(start);document.removeEventListener("visibilitychange",check)}
 },[id,path])
 if(!note)return null
 function close(){if(note){sessionStorage.setItem("care:"+id,note.id);void api(base+"/seen",false,{id:note.id}).catch(()=>{})}set(null)}
 return <Modal close={close}><h2 className="text-xl font-black">{note.title}</h2><p className="my-5 whitespace-pre-wrap break-words">{note.message}</p><Link href="/support" className={primary} onClick={close}>View support history</Link></Modal>
}
export default function Care({staff=false}:{staff?:boolean}){
 const [rows,set]=useState<Ticket[]>([]),[selected,select]=useState(""),[topic,pick]=useState(""),[error,say]=useState(""),[busy,wait]=useState(false),[q,search]=useState(""),[url,image]=useState(""),[status,filter]=useState("Active"),[action,choose]=useState("Reply")
 const endpoint=desk+(staff?"/admin":"")
 const t=rows.find(x=>x.id===selected)
 const rename=topic==="Personal name"||topic==="Shop name"
 const closed=(x:Ticket)=>["Approved","Declined","Resolved"].includes(x.state)
 const list=rows.filter(x=>!staff||((status==="All"||closed(x)===(status==="Closed"))&&[x.topic,x.subject,x.customer,x.email,x.id,x.state].join(" ").toLowerCase().includes(q.toLowerCase())))
 const version=useRef(0),[reviewed,inspect]=useState("")
 async function load(){
  const n=++version.current
  try{const data=await api(endpoint,staff);if(n===version.current)set(data.tickets)}catch(e){if(n===version.current)say((e as Error).message)}
 }
 useEffect(()=>{void load();const h=setInterval(()=>{if(!document.hidden)void load()},45000);return ()=>{version.current++;clearInterval(h)}},[endpoint])
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
 async function preview(){
  try{const res=await fetch(endpoint+"/proof/"+selected,{cache:"no-store",headers:{Authorization:"Bearer "+token(true)}});if(!res.ok)throw Error();image(URL.createObjectURL(await res.blob()));inspect(selected+"/"+t?.modified)}catch{say("Evidence unavailable or expired.")}
 }
 async function submit(form:HTMLFormElement){
  if(busy)return
  const d=new FormData(form);wait(true);say("")
  try{
    if(staff&&t){
      if(action==="Approve"&&reviewed!==selected+"/"+t.modified)throw Error("Inspect the latest evidence before approval.")
      if(action==="Approve"&&!window.confirm("Apply the verified name “"+t.proposed+"”?"))return
      await api(endpoint,true,{id:t.id,message:String(d.get("message")||""),action,revision:t.modified,confirm:t.proposed||""})
    }else{
      d.set("topic",topic);d.set("id",selected)
      const f=d.get("file");if(f instanceof File&&f.size>3145728)throw Error("Choose an image under 3 MB.")
      await api(endpoint,false,d)
    }
    form.reset();pick("");choose("Reply");say("Saved.");await load()
  }catch(e){say((e as Error).message)}finally{wait(false)}
 }
 return <div className="mx-auto max-w-4xl space-y-5 px-4 py-7">
 <h1 id="cm-care-start" className="text-2xl font-black">{staff?"Support inbox":"How can we help?"}</h1>
 <input className={input} placeholder={staff?"Search tickets, customers or email":"Search help topics"} value={q} onChange={e=>search(e.target.value)}/>
 {staff?<div className="flex gap-2">{["Active","Closed","All"].map(k=><button key={k} className={status===k?primary:outline} onClick={()=>filter(k)}>{k}</button>)}</div>:
 <div className="flex flex-wrap gap-2">{Object.keys(topics).filter(k=>(k+" "+topics[k]).toLowerCase().includes(q.toLowerCase())||k==="Other").map(k=><button className={topic===k?primary:outline} key={k} onClick={()=>{pick(k);select("");say("")}}>{k}</button>)}</div>}
 {topic&&<div className="rounded-2xl bg-[#f8eef2] p-5 text-[#4b142b]"><strong>{topic}</strong><p className="mt-2 text-sm">{topics[topic]}</p></div>}
 {t&&<section className="rounded-2xl border border-current/15 p-4"><h2 className="text-lg font-bold">{t.subject||t.topic} · {t.state}</h2>
 {t.topic==="CampusMart"&&!closed(t)&&<div className="my-3"><span className="text-sm">{t.allowReplies?"Replies enabled":"Read-only announcement"}</span>
 {staff&&<button type="button" disabled={busy} className={outline} onClick={async()=>{
 const action=t.allowReplies?"Disable replies":"Enable replies"
 if(!window.confirm(action+" for this conversation?"))return
 wait(true)
 try{await api(endpoint,true,{id:t.id,revision:t.modified,action});say("Saved.");await load()}catch(e){say((e as Error).message)}finally{wait(false)}
 }}>{t.allowReplies?"Disable replies":"Enable replies"}</button>}</div>}
 <p className="text-xs opacity-75">{staff&&t.email} · {t.id.slice(0,8)} {staff&&t.agent&&" · Assigned "+t.agent}</p>
 {t.proposed&&<p className="my-3 font-bold">{t.original} → {t.proposed}</p>}
 {staff&&t.proof&&<button className={outline} onClick={preview}>Inspect evidence</button>}
 {t.entries?.map(x=><div key={x.id} className={"mt-3 rounded-xl p-3 "+(x.internal?"bg-amber-100 text-black":x.team?"bg-[#631f39] text-white":"bg-[#f6eff2] text-[#251821]")}><strong className="text-xs">{x.internal?"Private note":x.team?"CampusMart":t.customer||"You"} · {new Date(x.sent).toLocaleString()}</strong><p className="whitespace-pre-wrap break-words text-sm">{x.body}</p></div>)}</section>}
 {url&&<Modal close={()=>image("")}><img src={url} alt="Private evidence" className="w-full"/></Modal>}
 {(topic||t&&!closed(t)&&(staff||t.allowReplies))&&<form key={topic+selected} className="space-y-3" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}>
 {staff&&t&&<select value={action} onChange={e=>choose(e.target.value)} className={input}>{["Reply","Private note","Assign to me",...(t.allowReplies?["Request evidence"]:[]),...(t.proposed?(t.proof?["Approve","Decline"]:["Decline"]):["Resolve"])].map(v=><option key={v}>{v}</option>)}</select>}
 {rename&&<input className={input} name="name" required maxLength={80} placeholder="Exact requested name"/>}
 <textarea key={action} name="message" className={input} required={!staff||["Reply","Private note","Request evidence","Decline"].includes(action)} rows={4} maxLength={2000} placeholder={staff&&action==="Private note"?"Only visible to admins":"Write a message. Never include passwords, PINs or codes."}/>
 {!staff&&<label className="block text-sm">{rename?"Proof required":"Optional image"} · JPG, PNG or WebP up to 3 MB. Attachments replace the previous image and expire after 30 days or closure.<input type="file" required={rename} className="mt-2 w-full" name="file" accept="image/jpeg,image/png,image/webp"/></label>}
 <button className={primary} disabled={busy}>{busy?"Saving…":staff?action:t?"Send reply":"Contact support"}</button></form>}
 <p role="status" className="text-sm font-semibold">{error}</p>
 <h2 className="text-lg font-black">{staff?"Tickets":"My support requests"}</h2>
 {!list.length&&<p className="text-sm">No requests here yet.</p>}
 {list.map(x=><button key={x.id} className="block w-full rounded-xl border border-current/15 p-4 text-left" onClick={()=>{select(x.id);pick("");choose("Reply");say("");window.scrollTo(0,0);document.querySelector("#cm-care-start")?.scrollIntoView()}}><strong>{x.subject||x.topic} · {closed(x)?x.state:x.allowReplies?x.state:"Read-only"}</strong><p className="mt-1 text-sm opacity-75">{x.customer||"Ticket"} · {x.id.slice(0,8)} · {new Date(x.modified).toLocaleString()}</p></button>)}
 </div>
}
const historyCache:{token:string|null,items:Note[]}={token:null,items:[]}
export function OfficialHistory(){
 const [items,set]=useState<Note[]>(()=>typeof window!=="undefined"&&historyCache.token===token(false)?historyCache.items:[])
 useEffect(()=>{
   let stopped=false,pending=false
   async function update(){
     if(document.hidden||pending)return
     pending=true
     const session=token(false)
     try{const d=await api(base+"/inbox",false);if(!stopped&&session&&token(false)===session){
       const items=d.notifications.filter((x:Note)=>x.kind==="support")
       historyCache.token=session;historyCache.items=items;set(items)
     }}catch{}finally{pending=false}
   }
   void update()
   const timer=setInterval(update,15000)
   document.addEventListener("visibilitychange",update)
   return ()=>{document.removeEventListener("visibilitychange",update);stopped=true;clearInterval(timer)}
 },[])
 return <>{items.map(n=><Link key={n.id} href="/support" onClick={()=>void api(base+"/seen",false,{id:n.id}).catch(()=>{})} className="mb-3 block rounded-xl border border-current/10 p-4"><strong>{!n.seen&&"● "}{n.title}</strong><p className="mt-1 whitespace-pre-wrap break-words text-sm">{n.message}</p></Link>)}</>
}
