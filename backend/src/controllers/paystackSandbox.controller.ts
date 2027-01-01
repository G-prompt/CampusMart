import { totalKobo } from "../services/sandboxMoney";
import { randomUUID } from "node:crypto";
import type { Response } from "express";
import { prisma } from "../lib/prisma";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  initializePaystackSandbox,
  paystackSandboxConfigured,
  PaystackSandboxError,
} from "../integrations/paystackSandbox";
import { reconcilePaystackTest } from "../services/paystackTestReconciliation";

const MIN_NAIRA = 1000;
const MAX_NAIRA = 50000;
const referencePattern = /^CM-PST-SBX-[a-f0-9-]{36}$/i;
function requireConfigured(res: Response) {
  return res
    .status(503)
    .json({
      success: false,
      message: "Paystack sandbox is disabled. Live payments are not available.",
    });
}
function errorResponse(res: Response, e: unknown) {
  if (!(e instanceof PaystackSandboxError))
    console.error(
      "Paystack sandbox error",
      e instanceof Error ? e.name : "unknown",
    );
  return res
    .status(e instanceof PaystackSandboxError ? 502 : 500)
    .json({
      success: false,
      message:
        e instanceof PaystackSandboxError
          ? e.message
          : "Unable to complete this sandbox operation.",
    });
}

export function quote(req: AuthenticatedRequest, res: Response) {
  const value = Number(req.query.amount);
  if (!Number.isSafeInteger(value) || value < MIN_NAIRA || value > MAX_NAIRA)
    return res.sendStatus(400);
  return res.json({
    success: true,
    amountNaira: value,
    totalKobo: totalKobo(value),
  });
}
export function paystackSandboxStatus(
  _req: AuthenticatedRequest,
  res: Response,
) {
  return res.json({
    success: true,
    configured: paystackSandboxConfigured(),
    liveEnabled: false,
    walletCreditEnabled: false,
    withdrawalsEnabled: false,
  });
}

export async function startPaystackSandbox(
  req: AuthenticatedRequest,
  res: Response,
) {
  if (!paystackSandboxConfigured()) return requireConfigured(res);
  const userId = req.user?.id;
  if (!userId)
    return res
      .status(401)
      .json({ success: false, message: "Authentication required." });
  // Amount set by authenticated user for TEST ONLY; never trust arbitrary payment amounts for production orders.
  const amountNaira = req.body?.amountNaira;
  if (
    !Number.isSafeInteger(amountNaira) ||
    amountNaira < MIN_NAIRA ||
    amountNaira > MAX_NAIRA
  ) {
    return res
      .status(400)
      .json({
        success: false,
        message: "Select a whole-naira test amount from ₦1,000 to ₦50,000.",
      });
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, accountSuspendedAt: true },
    });
    if (!user || user.accountSuspendedAt)
      return res
        .status(403)
        .json({
          success: false,
          message: "Account not eligible for sandbox tests.",
        });
    if (req.body?.totalKobo !== totalKobo(amountNaira))
      return res
        .status(409)
        .json({
          success: false,
          message: "Refresh the fee estimate and confirm the total.",
        });
    const active = await prisma.paystackSandboxIntent.count({
      where: {
        userId,
        status: { in: ["created", "checkout_ready"] },
        createdAt: { gte: new Date(Date.now() - 3600_000) },
      },
    });
    if (active >= 3)
      return res
        .status(429)
        .json({
          success: false,
          message: "Review an existing test before opening more payments.",
        });
    const reference = `CM-PST-SBX-${randomUUID()}`;
    const intent = await prisma.paystackSandboxIntent.create({
      data: {
        userId,
        reference,
        amountNaira,
        amountKobo: totalKobo(amountNaira),
      },
    });
    try {
      const payment = await initializePaystackSandbox({
        reference,
        email: user.email,
        amountKobo: intent.amountKobo,
      });
      await prisma.paystackSandboxIntent.updateMany({
        where: { id: intent.id, status: "created" },
        data: { checkoutUrl: payment.checkoutUrl, status: "checkout_ready" },
      });
      return res
        .status(201)
        .json({
          success: true,
          reference,
          checkoutUrl:payment.checkoutUrl, accessCode: payment.accessCode,
          amountNaira,
          notice:
            "Paystack TEST payment only. Nothing will be added to CampusMart's spendable wallet.",
        });
    } catch (error) {
      await prisma.paystackSandboxIntent.updateMany({
        where: { id: intent.id, status: "created" },
        data: { status: "failed" },
      });
      throw error;
    }
  } catch (error) {
    return errorResponse(res, error);
  }
}

export async function verifyPaystackSandboxIntent(
  req: AuthenticatedRequest,
  res: Response,
) {
  if (!paystackSandboxConfigured()) return requireConfigured(res);
  const userId = req.user?.id;
  const reference = String(req.params.reference || "");
  if (!userId || !referencePattern.test(reference))
    return res
      .status(400)
      .json({ success: false, message: "Invalid test reference." });
  try {
    const intent = await prisma.paystackSandboxIntent.findFirst({
      where: { userId, reference },
    });
    if (!intent)
      return res
        .status(404)
        .json({ success: false, message: "Payment test not found." });
    if (
      intent.status === "verified_paid" ||
      intent.status === "review_required"
    ) {
      return res.json({
        success: true,
        status: intent.status,
        amountNaira: intent.amountNaira,
        spendableWalletCredit: 0,
      });
    }
    if (intent.status !== "checkout_ready")
      return res
        .status(409)
        .json({
          success: false,
          message: "This test cannot be checked in its current state.",
        });
    if (
      intent.lastCheckedAt &&
      Date.now() - intent.lastCheckedAt.getTime() < 8000
    ) {
      return res
        .status(429)
        .json({
          success: false,
          message: "Wait briefly before checking again.",
        });
    }
    const gate = await prisma.paystackSandboxIntent.updateMany({
      where: {
        id: intent.id,
        status: "checkout_ready",
        lastCheckedAt: intent.lastCheckedAt,
      },
      data: { lastCheckedAt: new Date() },
    });
    if (!gate.count)
      return res
        .status(409)
        .json({
          success: false,
          message: "A verification is already underway.",
        });
    const result = await reconcilePaystackTest(reference);
    return res.json({
      success: true,
      status: result.status,
      providerStatus: result.providerStatus,
      amountNaira: result.amountNaira,
      spendableWalletCredit: 0,
      notice: result.detail,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
}
