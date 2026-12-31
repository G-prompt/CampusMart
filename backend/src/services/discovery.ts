import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";
import { prisma as db } from "../lib/prisma";
import { rotate, words, type Item, type Interest } from "./rotation";
export const ddl = [
  "CREATE SCHEMA IF NOT EXISTS cm_discovery",
  "CREATE TABLE IF NOT EXISTS cm_discovery.preferences (uid text PRIMARY KEY REFERENCES public.\"User\"(id) ON DELETE CASCADE, enabled boolean NOT NULL DEFAULT true, since_at timestamptz NOT NULL DEFAULT 'epoch')",
  'CREATE TABLE IF NOT EXISTS cm_discovery.events (uid text REFERENCES public."User"(id) ON DELETE CASCADE, kind text, pid int, term text, stamp timestamptz DEFAULT now(), PRIMARY KEY(uid,kind,pid,term))',
  "CREATE INDEX IF NOT EXISTS discovery_age ON cm_discovery.events(stamp)",
];
let ready: Promise<void> | undefined;
async function init() {
  if (!ready)
    ready = (async () => {
      for (const sql of ddl) await db.$executeRawUnsafe(sql);
    })().catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
}
let cleaned = 0;
export async function activity(req: AuthenticatedRequest, res: Response) {
  res.set("Cache-Control", "private, no-store");
  const uid = req.user?.id;
  if (!uid) return res.sendStatus(401);
  try {
    await init();
    const { kind, ids, term, enabled } = req.body || {};
    if (kind === "clear" || kind === "settings") {
      if (kind === "settings" && typeof enabled !== "boolean")
        return res.sendStatus(400);
      const pref = await db.$transaction(async (tx) => {
        const [p] = await tx.$queryRaw<
          { enabled: boolean }[]
        >`INSERT INTO cm_discovery.preferences(uid,enabled,since_at) VALUES (${uid},${enabled !== false},now()) ON CONFLICT(uid) DO UPDATE SET since_at=now(),enabled=CASE WHEN ${kind}='clear' THEN cm_discovery.preferences.enabled ELSE EXCLUDED.enabled END RETURNING enabled`;
        await tx.$executeRaw`DELETE FROM cm_discovery.events WHERE uid=${uid}`;
        return p;
      });
      return res.json({ success: true, ...pref });
    }
    const pref = await db.$queryRaw<
      { enabled: boolean }[]
    >`SELECT enabled FROM cm_discovery.preferences WHERE uid=${uid}`;
    const active = pref[0]?.enabled !== false;
    if (kind === "status" || !active)
      return res.json({ success: true, enabled: active });
    if (
      ![
        "search",
        "category",
        "seen",
        "view",
        "cart",
        "save",
        "enquiry",
      ].includes(kind)
    )
      return res.sendStatus(400);
    if (kind === "search" || kind === "category") {
      const clean =
        typeof term === "string"
          ? words(term.slice(0, 80)).slice(0, 6).join(" ")
          : "";
      if (clean)
        await db.$executeRaw`INSERT INTO cm_discovery.events(uid,kind,pid,term) VALUES (${uid},${kind},0,${clean}) ON CONFLICT(uid,kind,pid,term) DO UPDATE SET stamp=now()`;
    } else {
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 40 ||
        ids.some((x) => !Number.isSafeInteger(x) || x < 1 || x > 2147483647)
      )
        return res.sendStatus(400);
      await db.$executeRaw`INSERT INTO cm_discovery.events(uid,kind,pid,term) SELECT ${uid},${kind},id,'' FROM public."Product" WHERE id=ANY(${ids}::int[]) AND "vendorId"<>${uid} AND NOT "isArchived" ON CONFLICT(uid,kind,pid,term) DO UPDATE SET stamp=now() WHERE cm_discovery.events.stamp<now()-interval '1 hour'`;
    }
    return res.json({ success: true, enabled: true });
  } catch {
    return res
      .status(503)
      .json({
        success: false,
        message: "Discovery preferences unavailable. Please retry.",
      });
  }
}
export async function discover<T extends Item>(uid: string, items: T[]) {
  try {
    await init();
    if (Date.now() - cleaned > 86400000) {
      await db.$executeRaw`DELETE FROM cm_discovery.events WHERE stamp<now()-interval '30 days'`;
      cleaned = Date.now();
    }
    const [user] = await db.$queryRaw<
      { school: string; campus: string; enabled: boolean }[]
    >`SELECT u."universityId" school,u.campus,coalesce(p.enabled,true) enabled FROM public."User" u LEFT JOIN cm_discovery.preferences p ON p.uid=u.id WHERE u.id=${uid}`;
    const history = user.enabled
      ? await db.$queryRaw<
          Interest[]
        >`SELECT kind,term,extract(epoch from now()-stamp)::float8/86400 age FROM (
 SELECT e.kind,coalesce(nullif(e.term,''),p.title||' '||p.category,'') term,e.stamp FROM cm_discovery.events e LEFT JOIN public."Product" p ON p.id=e.pid LEFT JOIN cm_discovery.preferences f ON f.uid=e.uid WHERE e.uid=${uid} AND e.kind<>'seen' AND e.stamp>coalesce(f.since_at,'epoch') 
 UNION ALL SELECT 'buy',i."productTitle",i."createdAt" FROM public."OrderItem" i JOIN public."Order" o ON o.id=i."orderId" LEFT JOIN cm_discovery.preferences f ON f.uid=o."buyerId" WHERE o."buyerId"=${uid} AND i.status::text='completed' AND o."paymentStatus"::text='paid' AND i."createdAt">coalesce(f.since_at,'epoch')
 ) signals WHERE stamp>now()-interval '30 days' ORDER BY stamp DESC LIMIT 80`
      : [];
    const exposures = await db.$queryRaw<
      { pid: number; n: number }[]
    >`SELECT pid,count(*)::int n FROM cm_discovery.events WHERE kind='seen' AND stamp>now()-interval '7 days' GROUP BY pid`;
    const order = rotate(
      items,
      user.enabled ? uid : "general",
      user.school,
      user.campus,
      history,
      new Map(exposures.map((x) => [x.pid, x.n])),
    );
    return { products: order, personalised: user.enabled };
  } catch {
    console.warn("Discovery unavailable, serving current catalogue");
    return {
      products: rotate(items, "general", "", "", [], new Map()),
      discoveryUnavailable: true,
    };
  }
}
