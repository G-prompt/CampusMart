import { checkTransfer, payoutPattern } from "../services/sandboxMoney";
import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { paystackSandboxConfigured } from "../integrations/paystackSandbox";
import { verifyPaystackWebhookSignature } from "../integrations/paystackWebhookSignature";
import {
  PAYSTACK_TEST_REFERENCE,
  reconcilePaystackTest,
} from "../services/paystackTestReconciliation";

type RawPaystackEvent = {
  event?: unknown;
  data?: {
    reference?: unknown;
    id?: unknown;
    domain?: unknown;
  };
};

/** Public, signed, test-only endpoint. Must be mounted BEFORE express.json(). */
export async function receivePaystackSandboxWebhook(
  req: Request,
  res: Response,
) {
  if (!paystackSandboxConfigured()) return res.sendStatus(503);
  if (!Buffer.isBuffer(req.body)) return res.sendStatus(415);
  const raw = req.body as Buffer;
  const verified = verifyPaystackWebhookSignature(
    raw,
    req.get("paystack-signature"),
    req.get("x-paystack-signature"),
    process.env.PAYSTACK_WEBHOOK_SECRET,
    process.env.NODE_ENV === "production"
      ? undefined
      : process.env.PAYSTACK_SECRET_KEY,
  );
  if (!verified) return res.sendStatus(401);
  let payload: RawPaystackEvent;
  try {
    payload = JSON.parse(raw.toString("utf8")) as RawPaystackEvent;
  } catch {
    return res.sendStatus(400);
  }
  if (
    !payload ||
    typeof payload.event !== "string" ||
    payload.event.length > 100 ||
    !payload.data ||
    typeof payload.data !== "object"
  ) {
    return res.sendStatus(400);
  }
  const eventType = payload.event;
  const reference =
    typeof payload.data.reference === "string" &&
    payload.data.reference.length <= 100
      ? payload.data.reference
      : null;
  const transactionId =
    typeof payload.data.id === "number" || typeof payload.data.id === "string"
      ? String(payload.data.id).slice(0, 100)
      : null;
  const domain = payload.data.domain;
  const payloadHash = createHash("sha256").update(raw).digest("hex");
  try {
    const intent =
      reference && PAYSTACK_TEST_REFERENCE.test(reference)
        ? await prisma.paystackSandboxIntent.findUnique({
            where: { reference },
            select: { userId: true },
          })
        : reference && payoutPattern.test(reference)
          ? await prisma.sandboxPayout.findUnique({
              where: { reference },
              select: { userId: true },
            })
          : null;
    const record = await prisma.paystackWebhookEvent.upsert({
      where: { payloadHash },
      update: {},
      create: {
        payloadHash,
        eventType,
        reference,
        userId: intent?.userId || null,
        providerTransactionId: transactionId,
        status: "received",
      },
    });
    if (
      [
        "verified",
        "ignored",
        "review_required",
        "unmatched",
        "success",
        "failed",
        "reversed",
      ].includes(record.status)
    ) {
      return res.status(200).json({ received: true, duplicate: true });
    }
    let status = "ignored";
    let detail = "Event safely recorded; not used for wallet credit.";
    if (
      ["transfer.success", "transfer.failed", "transfer.reversed"].includes(
        eventType,
      ) &&
      reference &&
      payoutPattern.test(reference)
    ) {
      const result = await checkTransfer(reference);
      status = result === "review" ? "review_required" : result;
      detail = "Paystack transfer verification returned " + result;
      if (status === "success" && eventType === "transfer.reversed")
        status = "pending";
    } else if (
      eventType === "charge.success" &&
      domain === "test" &&
      reference
    ) {
      const reconciliation = await reconcilePaystackTest(reference);
      status = !reconciliation.found
        ? "unmatched"
        : reconciliation.status === "verified_paid"
          ? "verified"
          : reconciliation.status === "review_required"
            ? "review_required"
            : "pending";
      detail = reconciliation.detail;
    } else if (
      eventType.startsWith("charge.dispute.") ||
      eventType.startsWith("refund.")
    ) {
      status = "review_required";
      detail =
        "Financial exception notification for manual investigation; no wallet mutation.";
    } else if (eventType === "charge.success") {
      status = "review_required";
      detail =
        "Unexpected environment or missing reference; no wallet mutation.";
    }
    await prisma.paystackWebhookEvent.updateMany({
      where: { id: record.id, status: { in: ["received", "pending"] } },
      data: {
        status,
        detail,
        processedAt: new Date(),
      },
    });
    if (status === "pending") return res.sendStatus(503);
    // Durable DB write and reconciliation completed before acknowledging. Errors return 503 for retry.
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error(
      "Paystack sandbox webhook processing failed",
      error instanceof Error ? error.name : "unknown",
    );
    return res.sendStatus(503);
  }
}
