"use client"
import {useEffect,useRef,useState} from "react"
import {usePathname} from "next/navigation"
import Link from "next/link"
import {useAuth} from "./AuthContext"
type Review={id:string;status:string;reviewedAt?:string;updatedAt?:string;decisionReason?:string}
type Notice={owner:string;key:string;stamp:string;status:string;note:string;sell:boolean}
const api=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/"
export default function VerificationNotice(){
 const {user,refreshSession}=useAuth()
 const path=usePathname(),owner=user?.id,verified=user?.studentVerificationStatus==="verified",admin=path?.startsWith("/admin")
 const [notice,set]=useState<Notice|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const refresh=useRef(refreshSession)
 useEffect(()=>{refresh.current=refreshSession},[refreshSession])
 useEffect(()=>{
   set(null)
   if(!owner||admin)return
   let stopped=false,pending=false
   const ctrl=new AbortController()
   async function check(){
     if(document.hidden||pending||stopped)return
     pending=true
     try{
       const token=localStorage.getItem("campusmart-token")
       if(!token)return
       const get=async(route:string)=>{
         const r=await fetch(api+route,{cache:"no-store",signal:ctrl.signal,headers:{Authorization:"Bearer "+token}})
         if(!r.ok)throw Error()
         return r.json()
       }
       const a:Review|undefined=(await get("verification/appeals/mine")).appeals?.[0]
       if(!a||(verified&&a.status!=="approved")||!["approved","rejected","more_information_required"].includes(a.status)){
         if(!stopped)set(null)
         return
       }
       const key="cm.review.v1."+owner,stamp=[a.id,a.status,a.reviewedAt||a.updatedAt].join("/")
       if(localStorage.getItem(key)===stamp)return
       const sell=a.status==="approved"&&!!(await get("vendor/eligibility").catch(()=>null))?.eligibility?.canSell
       if(!stopped&&token===localStorage.getItem("campusmart-token")&&localStorage.getItem(key)!==stamp){
         set(prev=>prev?.stamp===stamp?prev:{owner:String(owner),key,stamp,status:a.status,note:a.decisionReason?.trim()||"",sell})
         if(a.status==="approved")void refresh.current()
       }
     }catch{}finally{pending=false}
   }
   void check()
   const timer=setInterval(check,60000)
   document.addEventListener("visibilitychange",check)
   window.addEventListener("online",check)
   return ()=>{stopped=true;ctrl.abort();clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check)}
 },[owner,admin,verified])
 useEffect(()=>{if(notice&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[notice])
 if(!notice||notice.owner!==owner||admin)return null
 const ok=notice.status==="approved",more=notice.status==="more_information_required"
 function close(){
   if(notice)try{localStorage.setItem(notice.key,notice.stamp)}catch{}
   set(null)
 }
 return <dialog ref={dialog} aria-labelledby="review-heading" onCancel={close}
   className="m-auto w-[calc(100%-32px)] max-w-sm rounded-3xl border-0 bg-white p-6 text-[#271c22] shadow-2xl backdrop:bg-black/60">
   <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-[#631f39]">
    <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-[#ffcf42] text-lg">{ok?"✓":"!"}</span>Student verification
   </div>
   <h2 id="review-heading" className="mt-4 text-2xl font-black leading-tight">{ok?"Verification successful":more?"More information needed":"Verification declined"}</h2>
   <p className="mt-2 text-sm">{ok?(notice.sell?"You can now sell on CampusMart.":"Your student identity has been verified.") :more?"Please update your evidence so we can finish your review.":"Review the feedback before trying again."}</p>
   {!ok&&notice.note&&<blockquote className="mt-4 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[#faf1f4] p-4 text-sm">{notice.note}</blockquote>}
   <Link className="mt-5 block rounded-xl bg-[#ffcf42] p-3 text-center text-sm font-bold text-black" onClick={close} href={ok?notice.sell?"/vendor/dashboard":"/sell":"/vendor/verification"}>{ok?notice.sell?"Open dashboard":"Seller setup":"Review verification"}</Link>
   <button type="button" className="mt-2 w-full p-3 text-sm font-bold" onClick={close}>Close</button>
 </dialog>
}

/* CampusMart 084 */
