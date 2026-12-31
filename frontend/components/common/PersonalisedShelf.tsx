 "use client";
import {useEffect,useRef,useState} from "react";
import type {Product} from "@/lib/products";
import {catalogue,guestKey,guestOrder,observeCards,signal} from "@/lib/discovery";
import {useAuth} from "./AuthContext";
import ProductCard from "./ProductCard";
export default function PersonalisedShelf({products}:{products:Product[]}){
 const {user}=useAuth()
 const [rows,setRows]=useState<Product[]>([])
 const host=useRef<HTMLDivElement>(null)
 const [status,setStatus]=useState("")
 useEffect(()=>{
 const abort=new AbortController()
 setRows([])
 if(user?.id){
 void catalogue((process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/products",abort.signal,true)
 .then(r=>r.json()).then(d=>{if(!abort.signal.aborted&&d.personalised&&Array.isArray(d.products))setRows(d.products.slice(0,9))}).catch(()=>{})
 }else if(sessionStorage.getItem(guestKey))setRows(guestOrder(products).slice(0,9))
 return ()=>abort.abort()
 },[user?.id,products])
 useEffect(()=>{if(host.current)return observeCards(host.current)},[rows])
 if(!rows.length)return null
 return <section className="cm20-merch-section py-12"><div className="main-container">
 <h2 className="cm20-section-title">A little more your style</h2>
 <p className="cm20-muted mt-2 text-sm">Picks from your activity and fresh discoveries.</p>
 <button type="button" className="cmx-clear-interest" onClick={async()=>{const ok=await signal("clear");if(ok){localStorage.removeItem("campusmart-search-history");setRows([])}else setStatus("Could not clear recommendations. Try again.")}}>Clear recommendation history</button><span role="status">{status}</span>
 <div ref={host} className="cm-three mt-7">{rows.map(p=><div key={p.id} data-cm-id={p.id}><ProductCard product={p}/></div>)}</div>
 </div></section>
}
