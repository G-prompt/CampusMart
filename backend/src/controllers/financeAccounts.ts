import type { Request, Response } from "express";
import { prisma as p } from "../lib/prisma";
import { mode } from "../services/mode";
export async function accounts(req: Request, res: Response) {
  const sandbox = mode() === "sandbox",
    exact = String(req.query.account || "").trim(),
    s = String(exact || req.query.search || "")
      .trim()
      .slice(0, 90);
  if (!s) return res.json({ success: true, accounts: [], sandbox });
  const q = { contains: s, mode: "insensitive" as const };
  const accounts = await p.$transaction(
    async (tx) => {
      const users = await tx.user.findMany({
        where: exact ? {id:exact} : {
          OR: [
            { id: s },
            { name: q },
            { email: q },
            { vendorProfile: { is: { businessName: q } } },
          ],
        },
        select: { id: true, name: true, email: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 20,
      });
      const userId = { in: users.map((u) => u.id) };
      const rows = new Map(
        users.map((u) => [
          u.id,
          {
            ...u,
            deposits: 0,
            withdrawals: 0,
            earned: 0,
            available: 0,
            pending: 0,
          },
        ]),
      );
      const holdings = sandbox ? tx.testOrderHold : tx.liveHold;
      for (const h of await (holdings as typeof tx.liveHold).groupBy({
        by: ["vendorId"],
        where: { vendorId: userId, status: "held" },
        _sum: { amount: true },
      }))
        rows.get(h.vendorId)!.pending = h._sum.amount || 0;
      if (sandbox) {
        for (const e of await tx.testOrderEntry.groupBy({
          by: ["userId", "kind"],
          where: { userId },
          _sum: { amount: true },
        })) {
          const row = rows.get(e.userId)!;
          row.available += e._sum.amount || 0;
          if (e.kind === "seller_settlement") row.earned = e._sum.amount || 0;
        }
        for (const d of await tx.paystackSandboxIntent.groupBy({
          by: ["userId"],
          where: { userId, status: "verified_paid" },
          _sum: { amountNaira: true },
        })) {
          const row = rows.get(d.userId)!;
          row.deposits = d._sum.amountNaira || 0;
          row.available += row.deposits;
        }
        for (const w of await tx.sandboxPayout.groupBy({
          by: ["userId", "status"],
          where: { userId, status: { in: ["pending", "review", "success"] } },
          _sum: { amount: true, fee: true },
        })) {
          const row = rows.get(w.userId)!;
          row.available -= (w._sum.amount || 0) + (w._sum.fee || 0);
          if (w.status === "success") row.withdrawals = w._sum.amount || 0;
        }
      } else {
        for (const e of await tx.liveEntry.groupBy({
          by: ["userId"],
          where: { userId, kind: "seller_settlement" },
          _sum: { amount: true },
        }))
          rows.get(e.userId)!.earned = e._sum.amount || 0;
        for (const w of await tx.liveWallet.findMany({ where: { userId } }))
          rows.get(w.userId)!.available = w.balance;
        for (const r of await tx.moneyRequest.groupBy({
          by: ["userId", "kind"],
          where: { userId, status: "success" },
          _sum: { amount: true },
        })) {
          const row = rows.get(r.userId)!;
          if (r.kind === "deposit") row.deposits = r._sum.amount || 0;
          if (r.kind === "withdrawal") row.withdrawals = r._sum.amount || 0;
        }
      }
      return [...rows.values()];
    },
    { isolationLevel: "RepeatableRead" },
  );
  return res.json({ success: true, accounts, sandbox });
}
