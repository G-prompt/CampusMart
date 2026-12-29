"use client";

import {useEffect, useMemo, useState} from "react";
import {useAuth} from "./AuthContext";
import ProductCard from "@/components/common/ProductCard";
import type {Product} from "@/lib/products";

const KEY = "campusmart-search-history";
const normalize = (s:string) => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

/** First-party, same-browser suggestions only. No cross-app tracking or hidden data capture. */
export default function PersonalisedShelf({products}:{products:Product[]}) {
  const {user}=useAuth();
  const [interests,setInterests]=useState<string[]>([]);
  useEffect(()=>{
    try {const value=JSON.parse(localStorage.getItem(KEY)||"[]");if(Array.isArray(value))setInterests(value.filter((v):v is string=>typeof v==="string").slice(0,5));}catch{}
  }, []);
  const suggestions=useMemo(()=>{
    if(!interests.length || products.length<3)return [];
    const words=interests.map(normalize).filter(s=>s.length>=2);
    if(!words.length)return [];
    const local=(p:Product)=>Number(user?.universityId&&p.sellerUniversityId?user.universityId===p.sellerUniversityId:!!user?.campus&&normalize(user.campus)===normalize(p.sellerCampus||""));
    const related=products.map(product=>{
      const haystack=normalize(`${product.title} ${product.category} ${product.description || ""}`);
      const score=words.reduce((best,w,i)=> Math.max(best,haystack.includes(w)?(5-i):w.split(" ").some(part=>part.length>2&&haystack.includes(part))?(2-i*.2):0),0);
      return {product,score};
    });
    const matches=related.filter(x=>x.score>0).sort((a,b)=>local(b.product)-local(a.product)||b.score-a.score||b.product.id-a.product.id);
    if(!matches.length)return [];
    const explore=related.filter(x=>x.score===0).sort((a,b)=>local(b.product)-local(a.product)||b.product.id-a.product.id);
    const result:Product[]=[];
    const counts=new Map<string,number>();
    let m=0,e=0;
    while(result.length<8 && (m<matches.length||e<explore.length)){
      const chooseExplore=result.length%3===2 && e<explore.length;
      const pool=chooseExplore?explore:matches;
      let item=pool===matches?matches[m++]:explore[e++];
      if(!item){item=pool===matches?explore[e++]:matches[m++];}
      if(!item)break;
      if(result.some(p=>p.id===item.product.id))continue;
      if((counts.get(item.product.category)||0)>=4 && related.length>8)continue;
      counts.set(item.product.category,(counts.get(item.product.category)||0)+1);
      result.push(item.product);
    }
    return result.sort((a,b)=>local(b)-local(a));
  },[products,interests,user]);
  if(suggestions.length<2)return null;
  return <section className="cm20-merch-section py-12 sm:py-16">
    <div className="main-container">
      <div className="flex flex-wrap justify-between gap-3 items-end"><div><p className="cm20-eyebrow">Based on your CampusMart searches</p><h2 className="cm20-section-title mt-3">A little more your style</h2><p className="cm20-muted mt-2 text-sm">A mix of related finds and fresh discoveries, from searches on this browser.</p></div>
        <button type="button" className="cmx-clear-interest" onClick={()=>{localStorage.removeItem(KEY);setInterests([]);}}>Clear my search interests</button>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">{suggestions.map(p=><ProductCard key={p.id} product={p}/>)}</div>
    </div>
  </section>;
}
