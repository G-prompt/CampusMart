import type { Response } from "express";
import type { AuthenticatedAdminRequest as Request } from "../middleware/adminAuth.middleware";
import { prisma } from "../lib/prisma";
import { mode } from "../services/mode";
import { Prisma } from "../generated/prisma/client";

type Tx = Prisma.TransactionClient;
async function totals(tx: Tx, env: string) {
  const test = env === "sandbox";
  const holds = test ? Prisma.sql`"TestOrderHold"` : Prisma.sql`"LiveHold"`;
  const entries = test ? Prisma.sql`"TestOrderEntry"` : Prisma.sql`"LiveEntry"`;
  const flag = test ? Prisma.sql`o.sandbox` : Prisma.sql`o.live`;
  // Recognise the buyer fee once, when the last hold closes. Commission follows each seller credit.
  const rows = await tx.$queryRaw<
    { period: string; income: number; draws: number }[]
  >(Prisma.sql`
 WITH events AS (
 SELECT MAX(h."updatedAt") AS dt, o.fee::bigint * 100 AS earned, 0::bigint AS drawn
 FROM "Order" o JOIN ${holds} h ON h."orderId"=o.id
 WHERE ${flag} GROUP BY o.id,o.fee
 HAVING BOOL_OR(h.status='settled') AND NOT BOOL_OR(h.status='held')
 UNION ALL
 SELECT e."createdAt", (h.amount::bigint-e.amount)*100,0
 FROM ${entries} e JOIN ${holds} h ON h."orderId"=e."orderId" AND h."vendorId"=e."vendorId"
 WHERE h.status='settled' AND e.kind='seller_settlement'
 UNION ALL SELECT "withdrawnAt",0,"amountKobo" FROM "PlatformDraw" WHERE environment=${env}
 )
 SELECT to_char(dt+interval '1 hour','YYYY-MM') AS period, SUM(earned)::float8/100 AS income,SUM(drawn)::float8/100 AS draws
 FROM events GROUP BY 1 ORDER BY 1 DESC`);
  const period = new Date(Date.now() + 3600000).toISOString().slice(0, 7);
  const sum = (prefix: string) =>
    rows
      .filter((r) => r.period.startsWith(prefix))
      .reduce((n, r) => n + Math.round(100 * r.income), 0) / 100;
  return {
    period,
    month: sum(period),
    year: sum(period.slice(0, 4)),
    gross: sum(""),
    withdrawn: rows.reduce((n, r) => n + Math.round(r.draws * 100), 0) / 100,
    rows,
  };
}
export async function books(req: Request, res: Response) {
  const env = mode();
  if (!["live", "sandbox"].includes(env))
    return res
      .status(409)
      .json({ success: false, message: "Wallet mode is restricted." });
  try {
    const data = await prisma.$transaction(
      async (tx) => ({
        ...(await totals(tx, env)),
        history: (
          await tx.platformDraw.findMany({
            where: { environment: env },
            orderBy: { withdrawnAt: "desc" },
            take: 25,
            select: { amountKobo: true, reference: true, withdrawnAt: true },
          })
        ).map(({ amountKobo, ...r }) => ({
          ...r,
          amount: Number(amountKobo) / 100,
        })),
      }),
      { isolationLevel: "RepeatableRead" },
    );
    return res.json({
      success: true,
      ...data,
      environment: env,
      canRecord: req.admin?.role === "super_admin",
    });
  } catch {
    return res
      .status(503)
      .json({
        success: false,
        message:
          "Earnings history unavailable. Check the platform draws migration.",
      });
  }
}
export async function draw(req: Request, res: Response) {
  const admin = req.admin,
    environment = mode();
  if (admin?.role !== "super_admin")
    return res
      .status(403)
      .json({ success: false, message: "Super Admin required." });
  const reference = String(req.body?.reference || "")
      .trim()
      .toUpperCase(),
    amount = String(req.body?.amount || "");
  const withdrawnAt = new Date(String(req.body?.date || "") + "+01:00");
  if (
    req.body?.environment !== environment ||
    !["live", "sandbox"].includes(environment) ||
    req.body?.confirm !== true ||
    !/^\d{1,12}(\.\d{1,2})?$/.test(amount) ||
    Number(amount) <= 0 ||
    !Number.isFinite(+withdrawnAt) ||
    +withdrawnAt > Date.now() ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(req.body.date) ||
    !/^[A-Z0-9][A-Z0-9_./-]{3,89}$/.test(reference)
  )
    return res
      .status(400)
      .json({
        success: false,
        message:
          "Check the amount, reference, wallet mode and withdrawal time.",
      });
  const amountKobo = BigInt(Math.round(Number(amount) * 100));
  try {
    const saved = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`LOCK TABLE "PlatformDraw" IN SHARE ROW EXCLUSIVE MODE`;
        const b = await totals(tx, environment);
        if (Number(amountKobo) > Math.round((b.gross - b.withdrawn) * 100))
          return false;
        const record = await tx.platformDraw.create({
          data: {
            environment,
            reference,
            amountKobo,
            withdrawnAt,
            actorAdminId: admin.id,
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorAdminId: admin.id,
            action: "platform_withdrawal_recorded",
            targetType: "PlatformDraw",
            targetId: record.id,
            afterState: JSON.stringify({
              amount,
              reference,
              environment,
              withdrawnAt,
            }),
          },
        });
        return true;
      },
      { isolationLevel: "ReadCommitted" },
    );
    if (!saved)
      return res
        .status(409)
        .json({
          success: false,
          message:
            "Amount exceeds remaining gross earnings. Reconcile the records.",
        });
    return res.json({ success: true });
  } catch (e) {
    return res
      .status(409)
      .json({
        success: false,
        message:
          (e as { code?: string }).code === "P2002"
            ? "This reference was already recorded."
            : "Could not record withdrawal. Refresh before retrying.",
      });
  }
}
export async function statement(req: Request, res: Response) {
  const userId = String(req.params.userId),
    env = mode(),
    test = env === "sandbox";
  if (!req.admin || (!test && env !== "live"))
    return res
      .status(403)
      .json({ success: false, message: "Statement unavailable in this mode." });
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const person = await tx.user.findUnique({
          where: { id: userId },
          select: { name: true, createdAt: true, role: true },
        });
        if (!person) return null;
        const select = {
          createdAt: true,
          kind: true,
          amount: true,
          orderId: true,
          reference: true,
        };
        const rows = await (
          test
            ? (tx.testOrderEntry as unknown as typeof tx.liveEntry)
            : tx.liveEntry
        ).findMany({
          where: { userId },
          select,
          orderBy: { createdAt: "asc" },
          take: 5001,
        });
        if (rows.length > 5000) throw Error("limit");
        const orders = await tx.order.findMany({
          where: {
            id: { in: rows.flatMap((r) => (r.orderId ? [r.orderId] : [])) },
          },
          select: {
            id: true,
            buyerId: true,
            items: {
              select: { vendorId: true, productTitle: true, quantity: true },
            },
          },
        });
        const products = new Map(
          orders.map((o) => [
            o.id,
            o.items
              .filter((i) => o.buyerId === userId || i.vendorId === userId)
              .map((i) => i.productTitle + " × " + i.quantity)
              .join(", "),
          ]),
        );
        const events = rows.map((e) => ({
          date: e.createdAt,
          kind: String(e.kind),
          amount: e.amount,
          ref: e.orderId || e.reference,
          detail: e.orderId ? products.get(e.orderId) || "" : "",
        }));
        if (test) {
          const deposits = await tx.paystackSandboxIntent.findMany({
            where: { userId, status: "verified_paid" },
            select: {
              amountNaira: true,
              reference: true,
              verifiedAt: true,
              createdAt: true,
            },
            take: 5001,
          });
          const payouts = await tx.sandboxPayout.findMany({
            where: { userId, status: { in: ["pending", "review", "success"] } },
            select: {
              reference: true,
              status: true,
              amount: true,
              fee: true,
              createdAt: true,
            },
            take: 5001,
          });
          for (const d of deposits)
            events.push({
              date: d.verifiedAt || d.createdAt,
              kind: "deposit",
              ref: d.reference,
              amount: d.amountNaira,
              detail: "",
            });
          for (const w of payouts)
            events.push({
              date: w.createdAt,
              kind: "withdrawal_" + w.status,
              amount: -(w.amount + w.fee),
              ref: w.reference,
              detail: "Includes fee of NGN " + w.fee,
            });
        }
        if (events.length > 5000) throw Error("limit");
        events.sort((a, b) => +a.date - +b.date);
        await tx.adminAuditLog.create({
          data: {
            actorAdminId: req.admin!.id,
            action: "account_statement_requested",
            targetType: "User",
            targetId: userId,
          },
        });
        return { person, events, environment: env, asOf: new Date() };
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    );
    if (!result)
      return res
        .status(404)
        .json({ success: false, message: "Account not found." });
    return res
      .set("Cache-Control", "no-store")
      .json({ success: true, ...result });
  } catch (e) {
    return res
      .status(500)
      .json({
        success: false,
        message:
          (e as Error).message === "limit"
            ? "Statement exceeds 5,000 records. No partial file created."
            : "Could not prepare statement.",
      });
  }
}
