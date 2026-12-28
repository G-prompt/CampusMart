import type { Response } from "express";
import bcrypt from "bcryptjs";
import { createHmac } from "node:crypto";
import { prisma } from "../lib/prisma";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";

// This controller deliberately has no funding, transfer, withdrawal or balance-edit endpoint.
// All amounts are integer NGN from the existing authoritative ledger.
const PAGE_SIZE = 20;
const PIN_ATTEMPT_LIMIT = 5;
const PIN_LOCK_MS = 30 * 60 * 1000;

function pinIsAcceptable(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{6}$/.test(value)) return false;
  if (/^(\d)\1{5}$/.test(value)) return false;
  if (["123456", "654321", "012345", "987654"].includes(value)) return false;
  return true;
}
export function pinPepper(): string | null {
  const pepper = process.env.WALLET_PIN_PEPPER;
  return pepper && pepper.length >= 32 ? pepper : null;
}
export function pinDigest(pin: string, pepper: string): string {
  return createHmac("sha256", pepper).update(`campusmart-wallet-pin-v1:${pin}`).digest("hex");
}
function serverError(res: Response, label: string, error: unknown) {
  // Never log request bodies, passwords, PINs or provider secrets.
  console.error(`Wallet ${label} failed`, error instanceof Error ? error.name : "unknown");
  return res.status(500).json({ success: false, message: "Unable to process wallet request." });
}
function userId(req: AuthenticatedRequest): string | null { return req.user?.id ?? null; }
function authRequired(res: Response) { return res.status(401).json({ success: false, message: "Authentication required." }); }

export async function walletSummary(req: AuthenticatedRequest, res: Response) {
  const id = userId(req); if (!id) return authRequired(res);
  try {
    const [wallet, pendingHolds] = await Promise.all([
      prisma.wallet.findUnique({ where: { userId: id }, select: { balance: true } }),
      prisma.walletHold.aggregate({ where: { vendorId: id, status: "held" }, _sum: { amount: true }, _count: { _all: true } }),
    ]);
    return res.json({
      success: true, currency: "NGN", availableBalance: wallet?.balance ?? 0,
      pendingSellerEarnings: pendingHolds._sum.amount ?? 0,
      pendingSellerHolds: pendingHolds._count._all,
      fundingEnabled: false, withdrawalsEnabled: false,
      caveat: "Internal database balances only. Development funding is not proof of external money. Paystack test payments do not credit spendable funds; bank payouts are disabled.",
    });
  } catch (e) { return serverError(res, "summary", e); }
}

export async function walletHistory(req: AuthenticatedRequest, res: Response) {
  const id = userId(req); if (!id) return authRequired(res);
  const rawPage = req.query.page;
  const page = rawPage === undefined ? 1 : Number(rawPage);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
    return res.status(400).json({ success: false, message: "Invalid page." });
  }
  const direction = req.query.direction;
  if (direction !== undefined && direction !== "in" && direction !== "out") {
    return res.status(400).json({ success: false, message: "Invalid transaction filter." });
  }
  try {
    const where = { userId: id, ...(direction === "in" ? { amount: { gt: 0 } } : direction === "out" ? { amount: { lt: 0 } } : {}) };
    const [total, entries] = await Promise.all([
      prisma.walletEntry.count({ where }),
      prisma.walletEntry.findMany({ where, select: {
        id: true, reference: true, kind: true, amount: true, orderId: true, createdAt: true,
      }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    ]);
    return res.json({ success: true, entries,
      pagination: { page, pageSize: PAGE_SIZE, total, pages: Math.ceil(total / PAGE_SIZE) },
      caveat: "Only recorded ledger activity is shown; no external bank transfers are enabled." });
  } catch (e) { return serverError(res, "history", e); }
}

export async function walletPinStatus(req: AuthenticatedRequest, res: Response) {
  const id = userId(req); if (!id) return authRequired(res);
  try {
    const record = await prisma.walletSecurity.findUnique({ where: { userId: id }, select: { pinSetAt: true, lockedUntil: true } });
    return res.json({ success: true, configured: !!record, pinSetAt: record?.pinSetAt ?? null,
      lockedUntil: record?.lockedUntil && record.lockedUntil > new Date() ? record.lockedUntil : null,
      setupAvailable: !!pinPepper(), withdrawalsEnabled: false });
  } catch (e) { return serverError(res, "PIN status", e); }
}

async function confirmAccountPassword(id: string, password: unknown): Promise<boolean> {
  if (typeof password !== "string" || !password || password.length > 256) return false;
  const account = await prisma.user.findUnique({ where: { id }, select: { passwordHash: true } });
  return !!account && bcrypt.compare(password, account.passwordHash);
}

export async function createWalletPin(req: AuthenticatedRequest, res: Response) {
  const id = userId(req); if (!id) return authRequired(res);
  const pepper = pinPepper();
  if (!pepper) return res.status(503).json({ success: false, message: "Wallet PIN setup is not configured on this server." });
  const { pin, confirmPin, currentPassword } = req.body ?? {};
  if (!pinIsAcceptable(pin) || pin !== confirmPin) {
    return res.status(400).json({ success: false, message: "Enter and confirm a non-obvious six-digit PIN." });
  }
  try {
    // Explicitly refuse overwriting an existing PIN even if a client replays setup.
    const existing = await prisma.walletSecurity.findUnique({ where: { userId: id }, select: { userId: true } });
    if (existing) return res.status(409).json({ success: false, message: "A withdrawal PIN is already set. Use Change PIN." });
    if (!(await confirmAccountPassword(id, currentPassword))) {
      return res.status(401).json({ success: false, message: "Current account password is incorrect." });
    }
    const pinHash = await bcrypt.hash(pinDigest(pin, pepper), 12);
    try {
      await prisma.walletSecurity.create({ data: { userId: id, pinHash } });
    } catch (e) {
      // Concurrent setup must not replace an existing PIN.
      return res.status(409).json({ success: false, message: "PIN setup was already completed or could not be saved. Refresh its status." });
    }
    return res.status(201).json({ success: true, message: "Withdrawal PIN created. Bank withdrawals remain disabled until CampusMart has an approved payout arrangement." });
  } catch (e) { return serverError(res, "PIN creation", e); }
}

export async function changeWalletPin(req: AuthenticatedRequest, res: Response) {
  const id = userId(req); if (!id) return authRequired(res);
  const pepper = pinPepper();
  if (!pepper) return res.status(503).json({ success: false, message: "Wallet PIN management is not configured." });
  const { currentPin, newPin, confirmPin, currentPassword } = req.body ?? {};
  if (!pinIsAcceptable(currentPin) || !pinIsAcceptable(newPin) || newPin !== confirmPin || newPin === currentPin) {
    return res.status(400).json({ success: false, message: "Provide the current PIN and a different, non-obvious six-digit PIN twice." });
  }
  try {
    const record = await prisma.walletSecurity.findUnique({ where: { userId: id } });
    if (!record) return res.status(404).json({ success: false, message: "Set a PIN before trying to change it." });
    if (record.lockedUntil && record.lockedUntil > new Date()) {
      return res.status(429).json({ success: false, message: "PIN attempts are temporarily locked. Try again later.", lockedUntil: record.lockedUntil });
    }
    if (!(await confirmAccountPassword(id, currentPassword))) {
      return res.status(401).json({ success: false, message: "Current account password is incorrect." });
    }
    const correct = await bcrypt.compare(pinDigest(currentPin, pepper), record.pinHash);
    if (!correct) {
      const nextAttempts = (record.lockedUntil ? 0 : record.failedAttempts) + 1;
      const update = await prisma.walletSecurity.updateMany({
        where: { userId: id, pinHash: record.pinHash, failedAttempts: record.failedAttempts },
        data: { failedAttempts: nextAttempts, lockedUntil: nextAttempts >= PIN_ATTEMPT_LIMIT ? new Date(Date.now() + PIN_LOCK_MS) : null },
      });
      if (update.count !== 1) return res.status(409).json({ success: false, message: "PIN state changed; please retry." });
      return res.status(401).json({ success: false, message: nextAttempts >= PIN_ATTEMPT_LIMIT ? "Too many attempts. PIN temporarily locked." : "Incorrect current PIN." });
    }
    const newHash = await bcrypt.hash(pinDigest(newPin, pepper), 12);
    const updated = await prisma.walletSecurity.updateMany({
      where: { userId: id, pinHash: record.pinHash, failedAttempts: record.failedAttempts },
      data: { pinHash: newHash, pinSetAt: new Date(), failedAttempts: 0, lockedUntil: null },
    });
    if (updated.count !== 1) return res.status(409).json({ success: false, message: "PIN was changed by another request. Refresh and retry." });
    return res.json({ success: true, message: "Withdrawal PIN changed successfully." });
  } catch (e) { return serverError(res, "PIN change", e); }
}
