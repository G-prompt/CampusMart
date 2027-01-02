"use client";
import {useState,useEffect} from "react";
import Link from "next/link";
import ProductCard from "./ProductCard";
import {choosePicks} from "@/lib/sponsoredPicks";
import {isServiceCategory,type Product} from "@/lib/products";

const api=(process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api";
export function ExploreMore(){
 return <div className="cm-explore-row"><Link href="/marketplace">Explore more</Link></div>
}
export default function CampusPicks({products}:{products:Product[]}){
 const [picks,setPicks]=useState<Product[]>([]);
 useEffect(()=>{
 let timer:number, controller:AbortController|undefined;
 let current=-1;
 const refresh=async()=>{
 const hour=Math.floor(Date.now()/3600000);
 if(current===hour)return;
 const first=current===-1;
 current=hour;
 clearTimeout(timer);controller?.abort();
 timer=window.setTimeout(refresh,(hour+1)*3600000-Date.now()+100);
 const request=controller=new AbortController();
 const get=async(path:string)=>{
 const res=await fetch(api+path,{cache:"no-store",signal:request.signal});
 if(!res.ok)throw Error();
 return res.json();
 };
 try{
 const [s,p]=await Promise.all([get("/sponsored"),first?{products}:get("/products")]);
 if(!request.signal.aborted)setPicks(choosePicks((p.products||[]).filter((product:Product)=>!isServiceCategory(product.category)),s.shops||[],hour));
 }catch{if(!request.signal.aborted){setPicks([]);current=-2;clearTimeout(timer);timer=window.setTimeout(refresh,60000);}}
 };
 void refresh();
 document.addEventListener("visibilitychange",refresh);
 return ()=>{controller?.abort();clearTimeout(timer);document.removeEventListener("visibilitychange",refresh)};
 },[products]);
 if(!picks.length)return null;
 return <section aria-labelledby="campus-picks" className="cm20-merch-section py-8 sm:py-12">
 <div className="main-container">
 <span className="cm20-eyebrow">Sponsored</span>
 <h2 className="cm20-section-title mt-2" id="campus-picks">CampusMart Picks</h2>
 <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-6">
 {picks.map(product=><ProductCard key={product.id} product={product} compact={false}/>)}
 </div><ExploreMore/></div></section>
}
