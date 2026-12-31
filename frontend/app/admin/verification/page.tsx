"use client";
import { useEffect, useRef, useMemo, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";
const API=process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN="campusmart-admin-token";
type Case={id:string;status:"pending"|"under_review"|"more_information_required";submittedName:string;submittedUniversityName:string;submittedMatricNumber?:string|null;submittedAt?:string|null;createdAt:string;reviewedBy?:{name:string}|null;evidenceCount:number};
const names:Record<string,string>={pending:"Pending",under_review:"Under review",more_information_required:"Student action"};
export default function VerificationQueue(){
 const [cases,setCases]=useState<Case[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[search,setSearch]=useState(""),[filter,setFilter]=useState("all"),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let alive=true;(async()=>{setLoading(true);setError("");try{const r=await fetch(`${API}/api/admin/verification/appeals`,{headers:{Authorization:`Bearer ${sessionStorage.getItem(TOKEN)??""}`},cache:"no-store"});const d=await r.json();if(!r.ok||!d.success||!Array.isArray(d.appeals))throw new Error(d.message||"Unable to load verification queue");if(alive)setCases(d.appeals);}catch(e){if(alive)setError(e instanceof Error?e.message:"Unable to load cases");}finally{if(alive)setLoading(false);}})();return()=>{alive=false;};},[refresh]);
 const counts=useMemo(()=>({pending:cases.filter(x=>x.status==="pending").length,under_review:cases.filter(x=>x.status==="under_review").length,more_information_required:cases.filter(x=>x.status==="more_information_required").length}),[cases]);
 const shown=useMemo(()=>cases.filter(x=>(filter==="all"||x.status===filter)&&`${x.submittedName} ${x.submittedUniversityName} ${x.submittedMatricNumber??""} ${x.reviewedBy?.name??""}`.toLowerCase().includes(search.toLowerCase())),[cases,filter,search]);
 const [batch,setBatch]=useState<Case[]>([]),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[report,setReport]=useState<string[]>([]),[progress,setProgress]=useState(0);
 const modal=useRef<HTMLDialogElement>(null);
 const eligible=shown.filter(c=>["pending","under_review"].includes(c.status)&&c.evidenceCount>=2);
 useEffect(()=>{if(batch.length)modal.current?.showModal()},[batch]);
 async function grant(){
   if(!checked||busy||!batch.length)return;
   setBusy(true);setProgress(0);
   const failed:string[]=[];let count=0;
   for(const c of batch){
     try{
       for(const step of (c.status==="pending"?["start-review","approve"]:["approve"])){
         const res=await fetch(API+"/api/admin/verification/appeals/"+encodeURIComponent(c.id)+"/"+step,{method:"POST",headers:{Authorization:"Bearer "+sessionStorage.getItem(TOKEN),"Content-Type":"application/json"},body:JSON.stringify(step==="approve"?{decisionReason:"Grant all · evidence reviewed by administrator"}:{})});
         const data=await res.json();
         if(!res.ok||!data.success)throw Error(data.message||"Check the case before retrying.");
       }
       count++;
     }catch(e){failed.push(c.submittedName+" — "+(e instanceof Error?e.message:"Check case status"))}
     setProgress(count+failed.length);
   }
   setReport([count+" approved · "+failed.length+" need review",...failed]);setBusy(false);setBatch([]);setRefresh(v=>v+1);
 }
 return <AdminShell title="Verification"><div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6"><header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Trust & identity</p><h2 className="mt-1 text-xl font-black">Student verification</h2><p className="text-xs text-slate-500">Oldest first. Open a case, start review and compare the student’s details with their documents.</p></div><div className="flex gap-2"><button className="rounded-lg bg-[#601e38] px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={loading||!!error||!eligible.length||busy} onClick={()=>{setChecked(false);setBatch([...eligible])}}>Grant all ({eligible.length})</button><button disabled={busy} onClick={()=>setRefresh(v=>v+1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold">Refresh queue</button></div></header>
 {report.length>0&&<section role="status" className="max-h-56 overflow-auto rounded-xl border bg-white p-3 text-sm">{report.map((line,i)=><p key={i}>{line}</p>)}</section>}
 {batch.length>0&&<dialog ref={modal} onCancel={e=>{if(busy)e.preventDefault();else setBatch([])}} aria-label="Confirm batch approval" className="m-auto w-[94%] max-w-lg rounded-2xl p-5 shadow-xl backdrop:bg-black/40">
 <h3 className="text-lg font-black">Approve {batch.length} student identities?</h3>
 <p className="my-2 text-sm">Only the filtered cases below will be submitted. Each approval can unlock seller access. Existing evidence and reviewer checks still apply.</p>
 <ul className="my-3 max-h-[36vh] overflow-auto rounded-xl border">{batch.map(c=><li key={c.id} className="border-b p-2 text-sm"><strong>{c.submittedName}</strong> · {c.submittedUniversityName} · {c.submittedMatricNumber} · {c.evidenceCount} files</li>)}</ul>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/>I reviewed each listed student's evidence and approve these identities.</label>
 <div className="mt-4 flex justify-end gap-3 text-sm font-bold"><button disabled={busy} onClick={()=>setBatch([])}>Cancel</button><button disabled={!checked||busy} className="rounded-lg bg-[#601e38] px-4 py-2 text-white disabled:opacity-50" onClick={()=>void grant()}>{busy?progress+" / "+batch.length:"Approve "+batch.length}</button></div></dialog>}
 <div className="grid grid-cols-3 gap-2">{[{label:"Pending",value:counts.pending},{label:"Under review",value:counts.under_review},{label:"Student action",value:counts.more_information_required}].map(x=><div key={x.label} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><p className="text-[11px] text-slate-500">{x.label}</p><p className="mt-1 text-2xl font-black">{loading?"…":x.value}</p></div>)}</div>
 <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex flex-wrap gap-2 border-b border-slate-100 p-3"><label className="min-w-[160px] flex-1"><span className="sr-only">Search cases</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search student, university or matric..." className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-500" /></label><select aria-label="Filter cases" value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All cases</option><option value="pending">Pending</option><option value="under_review">Under review</option><option value="more_information_required">Student action</option></select></div>
 {error?<p role="alert" className="p-5 text-sm text-red-700">{error}</p>:loading?<p className="p-5 text-sm text-slate-500">Loading verification cases...</p>:shown.length===0?<div className="p-8 text-center"><p className="font-bold">{cases.length?"No cases match your filters":"Verification queue is clear"}</p><p className="mt-1 text-xs text-slate-500">{cases.length?"Try a different search.":"There are no open student cases right now."}</p></div>:<div className="divide-y divide-slate-100">{shown.map(c=><article key={c.id} className="flex flex-wrap items-center gap-2.5 p-3 sm:px-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-black">{c.submittedName.slice(0,1).toUpperCase()}</span><div className="min-w-[160px] flex-1"><p className="text-sm font-bold">{c.submittedName}</p><p className="mt-0.5 text-xs text-slate-500">{c.submittedUniversityName} · {c.submittedMatricNumber||"No matric number"}</p><p className="mt-0.5 text-[11px] text-slate-500">{c.reviewedBy?.name?`Reviewer: ${c.reviewedBy.name} · `:""}{c.submittedAt?new Date(c.submittedAt).toLocaleDateString("en-GB"):"Awaiting submission"} · {c.evidenceCount} files</p></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${c.status==="pending"?"bg-amber-50 text-amber-800":c.status==="under_review"?"bg-blue-50 text-blue-700":"bg-orange-50 text-orange-800"}`}>{names[c.status]??c.status}</span><Link className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold hover:bg-slate-50" href={`/admin/verification/${c.id}`}>Open case →</Link></article>)}</div>}
 </section></div></AdminShell>;
}
