import { prisma } from "../lib/prisma";
import { verifyPaystackSandbox } from "../integrations/paystackSandbox";

export const PAYSTACK_TEST_REFERENCE = /^CM-PST-SBX-[a-f0-9-]{36}$/i;

export type ReconciliationResult = {
  found: boolean;
  reference: string;
  status: string;
  providerStatus?: string;
  amountNaira?: number;
  detail: string;
};

/** Provider verification is authoritative. No Wallet or WalletEntry writes. */
export async function reconcilePaystackTest(reference: string): Promise<ReconciliationResult> {
  if (!PAYSTACK_TEST_REFERENCE.test(reference)) {
    return { found: false, reference, status: "unmatched", detail: "Not a CampusMart sandbox reference." };
  }
  const intent = await prisma.paystackSandboxIntent.findUnique({
    where: { reference },
    include: { user: { select: { email: true } } },
  });
  if (!intent) return { found: false, reference, status: "unmatched", detail: "No corresponding sandbox payment intent." };
  if (intent.status === "verified_paid") {
    return { found: true, reference, status: intent.status, providerStatus: intent.providerStatus || undefined,
      amountNaira: intent.amountNaira, detail: "Already verified; no repeat processing." };
  }
  const payment = await verifyPaystackSandbox(reference);
  const isPaid = payment.status === "success";
  const matches = isPaid && payment.reference === intent.reference
    && payment.amount === intent.amountKobo && payment.currency === "NGN"
    && payment.domain === "test" && typeof payment.customer?.email === "string"
    && payment.customer.email.toLowerCase() === intent.user.email.toLowerCase();
  const desiredStatus = isPaid ? (matches ? "verified_paid" : "review_required") : "checkout_ready";
  // Keep suspicious records under review; never allow an older verification to reverse a paid record.
  if (intent.status !== "review_required" && desiredStatus !== "checkout_ready") {
    await prisma.paystackSandboxIntent.updateMany({
      where: { id: intent.id, status: { notIn: ["verified_paid", "review_required"] } },
      data: { status: desiredStatus, providerStatus: String(payment.status).slice(0, 70), verifiedAt: new Date() },
    });
  }
  const current = await prisma.paystackSandboxIntent.findUniqueOrThrow({ where: { id: intent.id }, select: { status: true, providerStatus: true } });
  return { found: true, reference, status: current.status, providerStatus: current.providerStatus || String(payment.status),
    amountNaira: intent.amountNaira,
    detail: current.status === "verified_paid" ? "Provider values match. Sandbox verified; no wallet credit." :
      current.status === "review_required" ? "Provider mismatch; manual investigation required." : "Payment not yet successful." };
}
