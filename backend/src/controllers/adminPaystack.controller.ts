import type { Response } from "express";
import { prisma } from "../lib/prisma";
import type { AuthenticatedAdminRequest } from "../middleware/adminAuth.middleware";
import { paystackSandboxConfigured } from "../integrations/paystackSandbox";
import { PAYSTACK_TEST_REFERENCE, reconcilePaystackTest } from "../services/paystackTestReconciliation";

const ALLOWED = ["created", "checkout_ready", "verified_paid", "review_required", "failed"];
function pageNumber(value: unknown) { const n = Number(value); return Number.isSafeInteger(n) ? Math.min(Math.max(n, 1), 10000) : 1; }
function safeQuery(value: unknown) { return typeof value === "string" ? value.trim().slice(0, 100) : ""; }

/** Read-only, super-admin-only financial sandbox records. Never join spendable wallet balances. */
export async function listPaystackSandboxTests(req: AuthenticatedAdminRequest, res: Response) {
  const page = pageNumber(req.query.page);
  const status = safeQuery(req.query.status);
  const q = safeQuery(req.query.q);
  if (status && !ALLOWED.includes(status)) return res.status(400).json({ success: false, message: "Unknown status filter." });
  try {
    const where = {
      ...(status ? { status } : {}),
      ...(q ? { OR: [
        { reference: { contains: q, mode: "insensitive" as const } },
        { user: { is: { email: { contains: q, mode: "insensitive" as const } } } },
        { user: { is: { name: { contains: q, mode: "insensitive" as const } } } },
      ] } : {}),
    };
    const [items, total, verified, review, pending] = await Promise.all([
      prisma.paystackSandboxIntent.findMany({ where, select: {
        id: true, reference: true, amountNaira: true, status: true, providerStatus: true,
        createdAt: true, verifiedAt: true, lastCheckedAt: true,
        user: { select: { id: true, name: true, email: true } },
      }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
      prisma.paystackSandboxIntent.count({ where }),
      prisma.paystackSandboxIntent.count({ where: { status: "verified_paid" } }),
      prisma.paystackSandboxIntent.count({ where: { status: "review_required" } }),
      prisma.paystackSandboxIntent.count({ where: { status: { in: ["created", "checkout_ready"] } } }),
    ]);
    return res.json({ success: true, items, total, page, pageSize: 25, totals: { verified, review, pending }, sandboxOnly: true, spendableWalletCredit: 0 });
  } catch (error) { console.error("Admin Paystack test list failed", error instanceof Error ? error.name : "unknown");
    return res.status(500).json({ success: false, message: "Unable to load test payments." }); }
}

export async function listPaystackWebhookEvents(req: AuthenticatedAdminRequest, res: Response) {
  const page = pageNumber(req.query.page);
  const q = safeQuery(req.query.q);
  try {
    const where = q ? { OR: [
      { reference: { contains: q, mode: "insensitive" as const } },
      { eventType: { contains: q, mode: "insensitive" as const } },
      { status: { contains: q, mode: "insensitive" as const } },
    ] } : {};
    const [items, total] = await Promise.all([
      prisma.paystackWebhookEvent.findMany({ where, select: {
        id: true, eventType: true, reference: true, status: true, detail: true,
        providerTransactionId: true, receivedAt: true, processedAt: true,
      }, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
      prisma.paystackWebhookEvent.count({ where }),
    ]);
    return res.json({ success: true, items, total, page, pageSize: 25 });
  } catch (error) { console.error("Admin webhook event list failed", error instanceof Error ? error.name : "unknown");
    return res.status(500).json({ success: false, message: "Unable to load webhook audit events." }); }
}

export async function reconcilePaystackAdmin(req: AuthenticatedAdminRequest, res: Response) {
  if (!paystackSandboxConfigured()) return res.status(503).json({ success: false, message: "Sandbox reconciliation is not available." });
  const adminId = req.admin?.id;
  const reference = String(req.params.reference || "");
  if (!adminId || !PAYSTACK_TEST_REFERENCE.test(reference)) return res.status(400).json({ success: false, message: "Invalid sandbox reference." });
  try {
    const intent = await prisma.paystackSandboxIntent.findUnique({ where: { reference }, select: {
      id: true, status: true, lastCheckedAt: true,
    } });
    if (!intent) return res.status(404).json({ success: false, message: "Test payment not found." });
    if (intent.lastCheckedAt && Date.now() - intent.lastCheckedAt.getTime() < 10000) {
      return res.status(429).json({ success: false, message: "Please wait before reconciling this reference again." });
    }
    await prisma.paystackSandboxIntent.update({ where: { id: intent.id }, data: { lastCheckedAt: new Date() } });
    const result = await reconcilePaystackTest(reference);
    await prisma.adminAuditLog.create({ data: {
      actorAdminId: adminId, action: "paystack_sandbox_reconcile", targetType: "paystack_sandbox_intent", targetId: intent.id,
      reason: "Super Admin manually reconciled sandbox reference with Paystack verify API.",
      beforeState: JSON.stringify({ status: intent.status }),
      afterState: JSON.stringify({ status: result.status, providerStatus: result.providerStatus }),
      outcome: "success",
    } });
    return res.json({ success: true, result, spendableWalletCredit: 0 });
  } catch (error) { console.error("Admin Paystack reconciliation failed", error instanceof Error ? error.name : "unknown");
    return res.status(502).json({ success: false, message: "Unable to verify this transaction with Paystack. Try again later." }); }
}
