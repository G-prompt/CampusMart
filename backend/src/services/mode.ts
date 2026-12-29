import { prisma } from "../lib/prisma";
import { paystackSandboxConfigured } from "../integrations/paystackSandbox";
export const mode = () => process.env.CAMPUSMART_WALLET_MODE || "restricted";
export const live = () => mode() === "live";
export const configured = () =>
  live() &&
  /^sk_live_[a-zA-Z0-9]{16,}$/.test(process.env.PAYSTACK_SECRET_KEY || "") &&
  /^whsec_.{16,}$/.test(process.env.PAYSTACK_WEBHOOK_SECRET || "") &&
  process.env.PAYSTACK_SANDBOX_ENABLED !== "true" &&
  process.env.PAYSTACK_TEST_TRANSFERS !== "true" &&
  process.env.PAYSTACK_HOSTED_TEST !== "true";
export const funding = () =>
  configured() && process.env.CAMPUSMART_LIVE_FUNDING === "true";
export const transfers = () =>
  configured() &&
  process.env.CAMPUSMART_LIVE_PAYOUTS === "true" &&
  /^\d{1,4}$/.test(process.env.CAMPUSMART_PAYOUT_FEE_NGN || "") &&
  Number(process.env.CAMPUSMART_PAYOUT_FEE_NGN) > 0;
export const globalTest = () =>
  mode() === "sandbox" &&
  process.env.CAMPUSMART_ISOLATED_TEST === "true" &&
  paystackSandboxConfigured();
export async function checkMode() {
  const m = mode();
  if (
    !["sandbox", "restricted", "live", "paused"].includes(m) ||
    (m === "sandbox" && !globalTest()) ||
    (live() && !configured())
  )
    throw Error("Inconsistent wallet environment");
  if (m === "paused") return;
  const expected = live() ? "live" : "sandbox";
  const row = await prisma.moneyEnvironment.findUnique({ where: { id: 1 } });
  if (row && row.mode !== expected)
    throw Error("Wallet database already bound to a different environment");
  if (!row && m !== "restricted") {
    if (live() && (await prisma.paystackSandboxIntent.count()))
      throw Error("Use a separate production database");
    const bound = await prisma.moneyEnvironment.upsert({
      where: { id: 1 },
      create: { id: 1, mode: expected },
      update: {},
    });
    if (bound.mode !== expected) throw Error("Conflicting wallet environment");
  }
}
