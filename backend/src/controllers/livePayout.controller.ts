import type { Response } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";
import type { AuthenticatedAdminRequest } from "../middleware/adminAuth.middleware";
import {
  request as paystackRequest,
  reconcile as checkTransfer,
} from "../services/liveMoney";
import { transfers as payoutsEnabled } from "../services/mode";
const payoutPattern = /^cm-out-[a-f0-9-]{36}$/;
import { pinDigest, pinPepper } from "./walletAccounts.controller";

function fail(res: Response, message: string, status = 400) {
  return res.status(status).json({ success: false, message });
}
export async function banks(_req: AuthenticatedRequest, res: Response) {
  if (!payoutsEnabled()) return fail(res, "Transfers are disabled.", 503);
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
  return {
    account,
    bank,
    amount,
    fee: Number(process.env.CAMPUSMART_PAYOUT_FEE_NGN),
  };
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
      "Check the bank, account and amount. Transfers must be enabled.",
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
    return fail(res, "Paystack could not verify this account.", 502);
  }
}
export async function withdraw(req: AuthenticatedRequest, res: Response) {
  const data = inputs(req.body),
    pepper = pinPepper(),
    userId = req.user!.id;
  if (!payoutsEnabled() || !pepper)
    return fail(res, "Transfers or PIN services are disabled.", 503);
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
  const existing = await prisma.moneyRequest.findUnique({
    where: { reference },
  });
  if (existing)
    return existing.userId === userId &&
      existing.amount === amount &&
      existing.kind === "withdrawal" &&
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
      result.domain !== "live" ||
      !/^RCP_[a-zA-Z0-9]+$/.test(result.recipient_code) ||
      result.details.account_number !== account ||
      result.details.bank_code !== bank
    )
      throw Error();
    recipient = result.recipient_code;
  } catch {
    return fail(res, "Paystack could not confirm this recipient.", 502);
  }
  const reserved = await prisma.$transaction(
    async (tx) => {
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
        (await tx.moneyRequest.findUnique({ where: { reference } })) ||
        (
          await tx.liveWallet.updateMany({
            where: { userId, balance: { gte: amount + fee } },
            data: { balance: { decrement: amount + fee } },
          })
        ).count !== 1
      )
        return false;
      await tx.walletSecurity.update({
        where: { userId },
        data: { failedAttempts: 0, lockedUntil: null },
      });
      await tx.moneyRequest.create({
        data: {
          userId,
          amount,
          feeKobo: fee * 100,
          kind: "withdrawal",
          recipient,
          reference,

          lastFour: account.slice(-4),
        },
      });
      await tx.liveEntry.create({
        data: {
          userId,
          amount: -(amount + fee),
          kind: "withdrawal_reserved",
          reference,
        },
      });
      return true;
    },
    { isolationLevel: "ReadCommitted" },
  );
  if (!reserved)
    return fail(
      res,
      "Check your balance, PIN status and previous requests before retrying.",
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
        reason: "CampusMart withdrawal",
      },
    });
    status = await checkTransfer(reference);
  } catch {
    /* Keep reserved until independently verified. */
  }
  return res.status(202).json({ success: true, status, reference });
}
