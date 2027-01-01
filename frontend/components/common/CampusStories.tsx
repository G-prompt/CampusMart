"use client";
import {useEffect,useState,useRef} from "react";
import Link from "next/link";
import Image from "next/image";
import styles from "./CampusStories.module.css";

const stories=[
 ["01-secure-handoff","Secure pickup","Shop with confidence.","Check your order before sharing your code.","Shop now","/marketplace","A student receives a parcel with a handoff code on their phone"],
 ["02-flash-sales","Campus flash sales","Big deals. Student prices.","Find limited-time offers from campus shops.","Shop deals","/marketplace","Two friends spot discounted sneakers on CampusMart"],
 ["03-service-bookings","Service bookings","Book talent on campus.","Choose a service and pick a time.","Find a service","/marketplace/services","A barber at work beside a confirmed booking"],
 ["04-sell-on-campus","Student shops","Your hustle, your shop.","Reach students nearby with your listings.","Start selling","/sell","A student photographs a yellow handbag for her shop"],
];
export default function CampusStories(){
 const [index,setIndex]=useState(0),[paused,pause]=useState(false),[hover,hold]=useState(false);
 const touch=useRef<number|null>(null);
 const move=(n:number)=>setIndex(i=>(i+n+stories.length)%stories.length);
 useEffect(()=>{if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)pause(true)},[]);
 useEffect(()=>{
   if(paused||hover)return;
   const timer=window.setInterval(()=>{if(!document.hidden)setIndex(i=>(i+1)%stories.length)},7500);
   return ()=>clearInterval(timer);
 },[index,paused,hover]);
 const [file,label,title,body,cta,href,alt]=stories[index];
 return <section aria-label="CampusMart highlights" aria-roledescription="carousel" className={styles.hero}
   onMouseEnter={()=>hold(true)} onMouseLeave={()=>hold(false)} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){pause(true);move(e.key==="ArrowLeft"?-1:1)}}}
   onFocus={e=>{if(e.target.matches(":focus-visible"))pause(true)}}>
   <div className={styles.photo} onTouchStart={e=>touch.current=e.touches[0].clientX}
     onTouchEnd={e=>{if(touch.current===null)return;const dx=e.changedTouches[0].clientX-touch.current;touch.current=null;if(Math.abs(dx)>45){pause(true);move(dx<0?1:-1)}}}>
     <Image key={file} src={"/stories/"+file+".webp"} fill unoptimized priority={index===0} sizes="100vw" alt={alt}/>
   </div>
   <div className={styles.copy} aria-live={paused?"polite":"off"}>
     <strong>{label}</strong><h1>{title}</h1><p>{body}</p>
     <div className={styles.links}><Link href={href}>{cta}</Link><Link href={index===3?"/marketplace":"/sell"}>{index===3?"Shop now":"Start selling"}</Link></div>
   </div>
   <div className={styles.controls}>
     {stories.map((s,i)=><button type="button" key={s[0]} aria-label={s[1]} aria-pressed={i===index} onClick={()=>{pause(true);setIndex(i)}}><span/></button>)}
     <button type="button" aria-label={paused?"Play slides":"Pause slides"} onClick={()=>pause(p=>!p)}>{paused?<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2 1L11 6L2 11Z"/></svg>:<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2 1h3v10H2ZM7 1h3v10H7Z"/></svg>}</button>
   </div>
 </section>
}
