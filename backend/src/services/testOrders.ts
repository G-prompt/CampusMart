import { globalTest, mode, configured } from "./mode";
import type { Prisma } from "../generated/prisma/client";
import { prisma } from "../lib/prisma";
import { paystackSandboxConfigured } from "../integrations/paystackSandbox";
import { testBalance, lockTestFunds } from "./sandboxMoney";
type Tx = Prisma.TransactionClient;
export function tester(id: string) {
  return (
    !!id &&
    (globalTest() ||
      (mode() === "restricted" &&
        (process.env.CAMPUSMART_TEST_USER_IDS || "")
          .split(",")
          .map((v) => v.trim())
          .includes(id)))
  );
}
export function allowedCart(id: string, sellers: string[]) {
  return (
    (tester(id) || configured()) &&
    sellers.length > 0 &&
    sellers.every((s) => s !== id && tester(s) === tester(id)) &&
    (!tester(id) || paystackSandboxConfigured())
  );
}
export async function snapshot(userId: string) {
  const sandbox = tester(userId);
  return prisma.$transaction(
    async (tx) => {
      const where = { vendorId: userId, status: "held" as const };
      const args = {
        where,
        _sum: { amount: true },
        _count: { _all: true },
      } as const;
      const held = sandbox
        ? await tx.testOrderHold.aggregate(args)
        : await tx.liveHold.aggregate(args);
      const availableBalance = sandbox
        ? await testBalance(tx, userId)
        : ((await tx.liveWallet.findUnique({ where: { userId } }))?.balance ??
          0);
      return {
        sandbox,
        availableBalance,
        pendingSellerEarnings: held._sum.amount ?? 0,
        pendingSellerHolds: held._count._all,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function debitTest(
  tx: Tx,
  orderId: string,
  buyerId: string,
  total: number,
  fee: number,
  parts: { vendorId: string; amount: number }[],
) {
  if (
    !tester(buyerId) ||
    !allowedCart(
      buyerId,
      parts.map((p) => p.vendorId),
    ) ||
    !Number.isSafeInteger(fee) || fee < 0 || fee > 100 ||
    !Number.isSafeInteger(total) ||
    parts.some((p) => !Number.isSafeInteger(p.amount) || p.amount <= 0) ||
    parts.reduce((a, p) => a + p.amount, fee) !== total
  )
    throw Error("Invalid test allocation");
  await lockTestFunds(tx, buyerId);
  if ((await testBalance(tx, buyerId)) < total) return false;
  await tx.testOrderEntry.create({
    data: {
      orderId,
      userId: buyerId,
      amount: -total,
      fee,
      reference: "test:checkout:" + orderId,
      kind: "checkout_debit",
    },
  });
  await tx.testOrderHold.createMany({
    data: parts.map((p) => ({ ...p, orderId })),
  });
  return true;
}
// Resolve from the order's persisted mode, regardless of subsequent changes to the tester list.
export async function finishTest(
  tx: Tx,
  orderId: string,
  vendorId: string,
  action: "settled" | "refunded",
) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { buyerId: true, fee: true, sandbox: true },
  });
  if (!order.sandbox) throw Error("Expected a test order");
  const h = await tx.testOrderHold.findUniqueOrThrow({
    where: { orderId_vendorId: { orderId, vendorId } },
  });
  const changed = await tx.testOrderHold.updateMany({
    where: { id: h.id, status: "held" },
    data: { status: action },
  });
  if (!changed.count) {
    if (h.status !== action) throw Error("Conflicting test hold state");
    return;
  }
  const refund = action === "refunded";
  const fee = refund ? 0 : Math.round(h.amount / 100);
  await tx.testOrderEntry.create({
    data: {
      orderId,
      vendorId,
      fee,
      userId: refund ? order.buyerId : vendorId,
      reference: "test:" + action + ":" + orderId + ":" + vendorId,
      kind: refund ? "seller_refund" : "seller_settlement",
      amount: h.amount - fee,
    },
  });
  if (
    refund &&
    !(await tx.testOrderHold.count({
      where: { orderId, status: { not: "refunded" } },
    }))
  ) {
    if(order.fee>0)await tx.testOrderEntry.create({
      data: {
        orderId,
        userId: order.buyerId,
        amount: order.fee,
        reference: "test:fee-refund:" + orderId,
        kind: "service_fee_refund",
      },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { paymentStatus: "refunded" },
    });
  }
}
