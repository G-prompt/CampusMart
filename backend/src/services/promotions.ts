import { prisma } from "../lib/prisma";
import type { Prisma } from "../generated/prisma/client";

export class PromoError extends Error {}
export function normalize(value:unknown){
 if(typeof value!=="string"||!/^[a-z0-9_-]{3,24}$/i.test(value.trim()))throw new PromoError("Enter a valid promo code.");
 return value.trim().toUpperCase();
}
let ready:Promise<void>|undefined;
export function ensurePromos(){
 return ready??=prisma.$transaction(async tx=>{
 await tx.$executeRawUnsafe("CREATE SCHEMA IF NOT EXISTS cm_promos");
 await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS cm_promos.campaign(
 code text PRIMARY KEY, discount integer NOT NULL CHECK(discount BETWEEN 1 AND 100),
 capacity integer NOT NULL CHECK(capacity>0), per_user integer NOT NULL CHECK(per_user>0),
 expires timestamptz NOT NULL, active boolean DEFAULT true NOT NULL, campus text NOT NULL,
 first_only boolean NOT NULL, created timestamptz DEFAULT now())`);
 await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS cm_promos.claim(
 checkout text PRIMARY KEY, code text NOT NULL REFERENCES cm_promos.campaign,
 buyer text NOT NULL,sandbox boolean NOT NULL,discount integer NOT NULL,claimed timestamptz DEFAULT now())`);
 await tx.$executeRawUnsafe("ALTER TABLE cm_promos.campaign ADD COLUMN IF NOT EXISTS campuses text[] NOT NULL DEFAULT '{}'::text[]");
 await tx.$executeRawUnsafe("CREATE INDEX IF NOT EXISTS promo_usage ON cm_promos.claim(code,sandbox,buyer)");
 }).catch(e=>{ready=undefined;throw e})
}
type Tx=Prisma.TransactionClient;
export async function quotePromo(tx:Tx,value:unknown,buyer:string,sandbox:boolean,key?:string){
 const code=normalize(value);
 // All redemptions for one campaign serialize. Preview never consumes capacity.
 const [c]=await tx.$queryRaw<{discount:number,capacity:number,per_user:number,campus:string,campuses:string[],first_only:boolean}[]>`
 SELECT discount,capacity,per_user,campus,campuses,first_only FROM cm_promos.campaign
 WHERE code=${code} AND active AND expires>clock_timestamp() FOR UPDATE`;
 if(!c)throw new PromoError("That code is invalid, paused or expired.");
 const targets=c.campuses?.length?c.campuses:c.campus?[c.campus]:[];
 if(targets.length&&!targets.includes((await tx.user.findUnique({where:{id:buyer},select:{universityId:true}}))?.universityId||""))throw new PromoError("This offer is for another campus.");
 if(c.first_only){
 await tx.$queryRaw`SELECT id FROM public."User" WHERE id=${buyer} FOR UPDATE`;
 if(await tx.order.count({where:{buyerId:buyer,sandbox}}))throw new PromoError("This offer is for first orders only.");
 }
 const [n]=await tx.$queryRaw<{used:number,mine:number}[]>`SELECT count(*)::int AS used,(count(*) FILTER (WHERE buyer=${buyer}))::int AS mine FROM cm_promos.claim WHERE code=${code} AND sandbox=${sandbox}`;
 if(n.used>=c.capacity||n.mine>=c.per_user)throw new PromoError("This code has reached its redemption limit.");
 if(key)await tx.$executeRaw`INSERT INTO cm_promos.claim(checkout,code,buyer,sandbox,discount) VALUES(${key},${code},${buyer},${sandbox},${c.discount})`;
 return {code,discount:c.discount,fee:100-c.discount};
}
