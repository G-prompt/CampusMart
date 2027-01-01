import {prisma} from "../lib/prisma";
import type {Prisma} from "../generated/prisma/client";
let ready: Promise<void>|undefined;
export function prepare(){
 return ready??=prisma.$transaction(async tx=>{
 await tx.$executeRawUnsafe("CREATE SCHEMA IF NOT EXISTS cm_shops");
 await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS cm_shops.follow(buyer text,vendor text,PRIMARY KEY(buyer,vendor))");
 await tx.$executeRawUnsafe("ALTER TABLE cm_shops.follow ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'highlights', ADD COLUMN IF NOT EXISTS since timestamptz NOT NULL DEFAULT now()");
 await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS cm_shops.inbox(uid text,k text,kind text,title text,body text,stamp timestamptz DEFAULT now(),seen boolean DEFAULT false,pending boolean DEFAULT true,lastpush timestamptz,vendor text,image text,PRIMARY KEY(uid,k))");
 await tx.$executeRawUnsafe("REVOKE ALL ON cm_shops.inbox FROM PUBLIC");
 await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS cm_shops.sale(product int PRIMARY KEY,vendor text NOT NULL,price int NOT NULL CHECK(price>0),expires timestamptz NOT NULL)");
 await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS cm_shops.booking(id text PRIMARY KEY,buyer text NOT NULL,vendor text NOT NULL,product int NOT NULL,slot timestamptz NOT NULL,status text NOT NULL DEFAULT 'pending')`);
 await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS cm_shops.schedule(product int PRIMARY KEY,vendor text NOT NULL,config jsonb NOT NULL)");
 await tx.$executeRawUnsafe("ALTER TABLE cm_shops.booking ADD COLUMN IF NOT EXISTS minutes int NOT NULL DEFAULT 30");
 await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS cm_shops.watch(product int,uid text,alert timestamptz,PRIMARY KEY(product,uid))");
 await tx.$executeRawUnsafe("CREATE UNIQUE INDEX IF NOT EXISTS confirmed_slot ON cm_shops.booking(vendor,slot) WHERE status='confirmed'");
 await tx.$executeRawUnsafe("CREATE UNIQUE INDEX IF NOT EXISTS pending_request ON cm_shops.booking(buyer,product,slot) WHERE status IN ('pending','confirmed')");
 }).catch(e=>{ready=undefined;throw e})
}
export async function prices<T extends {id:number,price:number}>(items:T[],tx?:Prisma.TransactionClient):Promise<(T&{originalPrice?:number,saleEnds?:Date})[]>{
 if(!tx)await prepare();
 const rows=await (tx||prisma).$queryRaw<{product:number,price:number,expires:Date}[]>`SELECT product,price,expires FROM cm_shops.sale WHERE expires>clock_timestamp()`;
 const map=new Map(rows.map(r=>[r.product,r]));
 return items.map(p=>{const sale=map.get(p.id);return sale&&sale.price<p.price?{...p,originalPrice:p.price,price:sale.price,saleEnds:sale.expires}:p})
}
