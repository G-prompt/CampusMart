import {live} from "../services/mode";
import {reconcile} from "../services/liveMoney";
import type { Response } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";
import type { AuthenticatedAdminRequest } from "../middleware/adminAuth.middleware";
import { paystackRequest } from "../integrations/paystackSandbox";
import {
  testBalance,lockTestFunds,
  checkTransfer,
  payoutsEnabled,
  payoutPattern,
} from "../services/sandboxMoney";
import { pinDigest, pinPepper } from "./walletAccounts.controller";

function fail(res: Response, message: string, status = 400) {
  return res.status(status).json({ success: false, message });
}
function page(q: unknown) {
  return Math.max(1, Math.min(10000, Math.floor(Number(q) || 1)));
}
const fields = {
  reference: true,
  amount: true,
  fee: true,
  lastFour: true,
  bankCode: true,
  status: true,
  createdAt: true,
} as const;
export async function activity(req: AuthenticatedRequest, res: Response) {
  const userId = req.user!.id;
  const skip = (page(req.query.page) - 1) * 10;
  const [balance, funding, payouts] = await prisma.$transaction(
    async (tx) =>
      Promise.all([
        testBalance(tx, userId),
        tx.paystackSandboxIntent.findMany({
          where: { userId },
          select: {
            reference: true,
            amountNaira: true,
            amountKobo: true,
            status: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: "desc" }, { reference: "desc" }],
          skip,
          take: 11,
        }),
        tx.sandboxPayout.findMany({
          where: { userId },
          select: fields,
          orderBy: [{ createdAt: "desc" }, { reference: "desc" }],
          skip,
          take: 11,
        }),
      ]),
    { isolationLevel: "RepeatableRead" },
  );
  return res.json({
    success: true,
    balance,
    enabled: payoutsEnabled(),
    funding: funding.slice(0, 10),
    payouts: payouts.slice(0, 10),
    more: funding.length > 10 || payouts.length > 10,
  });
}
export async function banks(_req: AuthenticatedRequest, res: Response) {
  if (!payoutsEnabled()) return fail(res, "Test transfers are disabled.", 503);
  try {
    const list = await paystackRequest<
      { code: string; name: string; active: boolean }[]
    >("/bank?currency=NGN&country=nigeria&perPage=100");
    return res.json({
      success: true,
      banks: list
        .filter((b) => b.active && /^\d{2,9}$/.test(b.code))
        .map(({ code, name }) => ({ code, name })),
    });
  } catch {
    return fail(res, "Could not load banks from Paystack.", 502);
  }
}
function inputs(body: any) {
  const { account, bank, amount } = body ?? {};
  if (
    typeof account !== "string" ||
    !/^\d{10}$/.test(account) ||
    typeof bank !== "string" ||
    !/^\d{2,9}$/.test(bank) ||
    !Number.isSafeInteger(amount) ||
    amount < 100 ||
    amount > 50000
  )
    return null;
  return { account, bank, amount, fee: amount <= 5000 ? 10 : 25 };
}
async function resolve(bank: string, account: string) {
  const data = await paystackRequest<{
    account_number: string;
    account_name: string;
  }>("/bank/resolve?account_number=" + account + "&bank_code=" + bank);
  if (data.account_number !== account || !data.account_name?.trim())
    throw Error("Resolution mismatch");
  return data.account_name.trim();
}
const limits = new Map<string, number[]>();
function limited(id: string) {
  const times = (limits.get(id) || []).filter((t) => Date.now() - t < 60000);
  if (times.length >= 6) return true;
  limits.set(id, [...times, Date.now()]);
  return false;
}
export async function preview(req: AuthenticatedRequest, res: Response) {
  const data = inputs(req.body);
  if (!payoutsEnabled() || !data)
    return fail(
      res,
      "Check the bank, account and amount. Test transfers must be enabled.",
    );
  if (limited(req.user!.id))
    return fail(res, "Wait a minute before checking another account.", 429);
  try {
    return res.json({
      success: true,
      name: await resolve(data.bank, data.account),
      fee: data.fee,
    });
  } catch {
    return fail(res, "Paystack could not verify this test account.", 502);
  }
}
export async function withdraw(req: AuthenticatedRequest, res: Response) {
  const data = inputs(req.body),
    pepper = pinPepper(),
    userId = req.user!.id;
  if (!payoutsEnabled() || !pepper)
    return fail(res, "Test transfers or PIN services are disabled.", 503);
  if (!data) return fail(res, "Check the account and amount.");
  const { pin, reference, name, fee } = req.body;
  if (
    typeof reference !== "string" ||
    !payoutPattern.test(reference) ||
    typeof pin !== "string" ||
    !/^\d{6}$/.test(pin) ||
    fee !== data.fee ||
    typeof name !== "string"
  )
    return fail(res, "Please verify the details and enter your PIN.");
  if (limited(userId))
    return fail(res, "Wait one minute before retrying.", 429);
  const { account, bank, amount } = data;
  const existing = await prisma.sandboxPayout.findUnique({
    where: { reference },
  });
  if (existing)
    return existing.userId === userId &&
      existing.amount === amount &&
      existing.bankCode === bank &&
      existing.lastFour === account.slice(-4)
      ? res.json({ success: true, status: existing.status, reference })
      : fail(res, "Reference already used.", 409);
  const security = await prisma.walletSecurity.findUnique({
    where: { userId },
  });
  if (!security) return fail(res, "Create your transaction PIN first.", 403);
  if (security.lockedUntil && security.lockedUntil > new Date())
    return fail(res, "PIN temporarily locked.", 429);
  if (!(await bcrypt.compare(pinDigest(pin, pepper), security.pinHash))) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "userId" FROM "WalletSecurity" WHERE "userId"=${userId} FOR UPDATE`;
      const row = await tx.walletSecurity.findUniqueOrThrow({
        where: { userId },
      });
      if (
        row.pinHash !== security.pinHash ||
        (row.lockedUntil && row.lockedUntil > new Date())
      )
        return;
      const count = (row.lockedUntil ? 0 : row.failedAttempts) + 1;
      await tx.walletSecurity.update({
        where: { userId },
        data: {
          failedAttempts: count,
          lockedUntil: count >= 5 ? new Date(Date.now() + 1800000) : null,
        },
      });
    });
    return fail(res, "Incorrect transaction PIN.", 403);
  }
  let recipient: string;
  try {
    if ((await resolve(bank, account)) !== name)
      return fail(res, "Account name changed. Verify again.", 409);
    const result = await paystackRequest<{
      recipient_code: string;
      domain: string;
      details: { account_number: string; bank_code: string };
    }>("/transferrecipient", {
      method: "POST",
      body: {
        type: "nuban",
        name,
        account_number: account,
        bank_code: bank,
        currency: "NGN",
      },
    });
    if (
      result.domain !== "test" ||
      !/^RCP_[a-zA-Z0-9]+$/.test(result.recipient_code) ||
      result.details.account_number !== account ||
      result.details.bank_code !== bank
    )
      throw Error();
    recipient = result.recipient_code;
  } catch {
    return fail(res, "Paystack could not confirm this test recipient.", 502);
  }
  const reserved = await prisma.$transaction(
    async (tx) => {
      await lockTestFunds(tx,userId);
      await tx.$queryRaw`SELECT "userId" FROM "WalletSecurity" WHERE "userId"=${userId} FOR UPDATE`;
      const row = await tx.walletSecurity.findUniqueOrThrow({
        where: { userId },
        include: { user: { select: { accountSuspendedAt: true } } },
      });
      if (
        row.user.accountSuspendedAt ||
        row.pinHash !== security.pinHash ||
        (row.lockedUntil && row.lockedUntil > new Date())
      )
        return false;
      if (
        (await tx.sandboxPayout.findUnique({ where: { reference } })) ||
        (await testBalance(tx, userId)) < amount + fee
      )
        return false;
      await tx.walletSecurity.update({
        where: { userId },
        data: { failedAttempts: 0, lockedUntil: null },
      });
      await tx.sandboxPayout.create({
        data: {
          userId,
          amount,
          fee,
          recipient,
          reference,
          bankCode: bank,
          lastFour: account.slice(-4),
        },
      });
      return true;
    },
    { isolationLevel: "ReadCommitted" },
  );
  if (!reserved)
    return fail(
      res,
      "Check your test balance, PIN status and previous requests before retrying.",
      409,
    );
  // Never resubmit after an ambiguous API response. A signed webhook or an admin check settles it.
  let status = "pending";
  try {
    await paystackRequest("/transfer", {
      method: "POST",
      body: {
        source: "balance",
        amount: amount * 100,
        currency: "NGN",
        recipient,
        reference,
        reason: "CampusMart test withdrawal",
      },
    });
    status = await checkTransfer(reference);
  } catch {
    /* Keep reserved until independently verified. */
  }
  return res.status(202).json({ success: true, status, reference });
}

export async function accounts(req: AuthenticatedAdminRequest, res: Response) {
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 120);
  if (!q) return fail(res, "Enter a name, account email or reference.");
  const match = { contains: q, mode: "insensitive" as const };
  const items = await prisma.user.findMany({
    where: {
      OR: [
        { id: q },
        { name: match },
        { email: match },
        {testEntries:{some:{OR:[{reference:match},{orderId:q}]}}},
        {payments:{some:{reference:match}}},{liveEntries:{some:{reference:match}}},{ walletEntries: { some: { reference: match } } },
        { sandboxPayouts: { some: { reference: match } } },
        { paystackSandboxIntents: { some: { reference: match } } },
      ],
    },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: (page(req.query.page) - 1) * 20,
    take: 21,
  });
  return res.json({
    success: true,
    items: items.slice(0, 20),
    more: items.length > 20,
  });
}
export async function inspect(req: AuthenticatedAdminRequest, res: Response) {
  const userId = String(req.params.id),
    skip = (page(req.query.page) - 1) * 20;
  const result = await prisma.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          name: true,
          email: true,
          liveWallet: { select: { balance: true } },
        },
      });
      if (!user) return null;
      const args = { where: { userId }, skip, take: 21 };
      const testEntries=await tx.testOrderEntry.findMany({...args,orderBy:[{createdAt:"desc"},{id:"desc"}]});
 const testHolds=await tx.testOrderHold.findMany({where:{vendorId:userId},skip,take:21,orderBy:[{createdAt:"desc"},{id:"desc"}]});
 const payments=await tx.moneyRequest.findMany({...args,select:{reference:true,status:true,kind:true,amount:true,lastFour:true,createdAt:true,feeKobo:true},orderBy:[{createdAt:"desc"},{reference:"desc"}]});
      const entries = await tx.liveEntry.findMany({
        ...args,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          kind: true,
          amount: true,
          createdAt: true,
          reference: true,
          orderId: true,
        },
      });
      const payouts = await tx.sandboxPayout.findMany({
        ...args,
        orderBy: [{ createdAt: "desc" }, { reference: "desc" }],
        select: fields,
      });
      const funding = await tx.paystackSandboxIntent.findMany({
        ...args,
        orderBy: [{ createdAt: "desc" }, { reference: "desc" }],
        select: {
          reference: true,
          status: true,
          amountNaira: true,
          amountKobo: true,
          createdAt: true,
        },
      });
      const holds = await tx.liveHold.findMany({
        where: { vendorId: userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: 21,
        select: { orderId: true, status: true, amount: true, createdAt: true },
      });
      const ledger = await tx.liveEntry.aggregate({
        where: { userId },
        _sum: { amount: true },
      });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: req.admin!.id,
          action: "wallet_history_read",
          targetType: "user",
          targetId: userId,
        },
      });
      return {
        user:{...user,wallet:user.liveWallet},payments:payments.slice(0,20).map(r=>({...r,kind:r.kind+" · "+r.status,fee:r.feeKobo/100})),testEntries:testEntries.slice(0,20),testHolds:testHolds.slice(0,20),
        balance: await testBalance(tx, userId),
        ledger: ledger._sum.amount ?? 0,
        entries: entries.slice(0, 20),
        payouts: payouts.slice(0, 20),
        holds: holds.slice(0, 20),
        funding: funding.slice(0, 20),
        more: [payments,testEntries,testHolds,entries, payouts, funding, holds].some((a) => a.length > 20),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
  return result
    ? res.json({ success: true, ...result })
    : fail(res, "Account unavailable.", 404);
}
export async function recheck(req: AuthenticatedAdminRequest, res: Response) {
  const reference = String(req.params.reference);
  if(live()&&/^cm-(in|out)-[a-f0-9-]{36}$/.test(reference)){
 await prisma.adminAuditLog.create({data:{actorAdminId:req.admin!.id,action:"live_request_check",targetType:"MoneyRequest",targetId:reference,outcome:"requested"}});
 try{return res.json({success:true,status:await reconcile(reference)})}catch{return fail(res,"Check the payment provider before taking further action.",502)}
 }
  if (!payoutPattern.test(reference)) return fail(res, "Invalid reference.");
  await prisma.adminAuditLog.create({
    data: {
      actorAdminId: req.admin!.id,
      action: "test_transfer_check",
      targetType: "SandboxPayout",
      targetId: reference,
      outcome: "requested",
    },
  });
  try {
    return res.json({ success: true, status: await checkTransfer(reference) });
  } catch {
    return fail(
      res,
      "Transfer unconfirmed. Check the Paystack test dashboard before further action.",
      502,
    );
  }
}

export async function openTransfers(
  req: AuthenticatedAdminRequest,
  res: Response,
) {
  if(live()){
 const items=await prisma.moneyRequest.findMany({where:{status:{in:["pending","review"]}},select:{amount:true,reference:true,status:true,kind:true,user:{select:{id:true,name:true,email:true}}},orderBy:[{createdAt:"desc"},{reference:"asc"}],take:21,skip:(page(req.query.page)-1)*20});
 return res.json({success:true,items:items.slice(0,20).map(r=>({...r.user,reference:r.reference,status:r.kind+" · "+r.status,amount:r.amount})),more:items.length>20})
 }
  const items = await prisma.sandboxPayout.findMany({
    where: { status: { in: ["pending", "review"] } },
    select: {
      ...fields,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ createdAt: "asc" }, { reference: "asc" }],
    take: 21,
    skip: (page(req.query.page) - 1) * 20,
  });
  return res.json({
    success: true,
    items: items
      .slice(0, 20)
      .map((r) => ({
        ...r.user,
        reference: r.reference,
        status: r.status,
        amount: r.amount,
      })),
    more: items.length > 20,
  });
}
