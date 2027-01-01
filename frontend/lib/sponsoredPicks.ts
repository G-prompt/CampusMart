import type {Product} from "./products";

// Stable per hour. A fixed circular queue gives every eligible shop equal airtime.
function seed(key:string){
 let h=2166136261;
 for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
 return h>>>0;
}
export function choosePicks(products:Product[], shops:{userId:string}[],hour:number){
 const groups=new Map<string,Product[]>();
 for(const {userId} of shops)if(userId)groups.set(userId,[]);
 const seen=new Set<number>();
 for(const product of products){
 const bucket=groups.get(product.vendorId||"");
 if(!bucket||seen.has(product.id))continue;
 seen.add(product.id);
 const score=Number(product.demandScore)||0, best=Number(bucket[0]?.demandScore)||0;
 if(score>best)bucket.length=0;
 if(score>=best)bucket.push(product);
 }
 const ids=[...groups.keys()].filter(id=>groups.get(id)!.length).sort((a,b)=>seed(a)-seed(b)||a.localeCompare(b));
 const count=Math.min(6,ids.length);
 if(!count)return [];
 const start=ids.length>6?hour*6:hour;
 const result:Product[]=[];
 for(let i=0;i<count;i++){
 const id=ids[(start+i)%ids.length], pool=groups.get(id)!;
 pool.sort((a,b)=>seed(id+":"+a.id)-seed(id+":"+b.id)||a.id-b.id);
 // Count the shop's own appearances, so a 12-shop rotation doesn't skip every second item.
 const visits=ids.length>6?Math.floor((start+i)/ids.length):hour;
 result.push(pool[(seed(id)+visits)%pool.length]);
 }
 return result;
}
