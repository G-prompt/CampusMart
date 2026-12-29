import type { Prisma } from "../generated/prisma/client";
import { prisma } from "../lib/prisma";
import {
  paystackRequest,
  paystackSandboxConfigured,
} from "../integrations/paystackSandbox";

export function payoutsEnabled() {
  return (
    paystackSandboxConfigured() &&
    process.env.PAYSTACK_TEST_TRANSFERS === "true"
  );
}
export function totalKobo(n: number) {
  const base = n * 100;
  const low = Math.ceil((base * 1000) / 985);
  return low < 250000
    ? low
    : Math.min(base + 200000, Math.ceil(((base + 10000) * 1000) / 985));
}
// Serialize withdrawals and order debits on the same user row.
export async function lockTestFunds(tx:Prisma.TransactionClient,id:string){
 const locked = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "public"."User" WHERE "id"=${id} FOR NO KEY UPDATE`;
 if(locked.length!==1) throw Error("Test account lock unavailable");
}
export async function testBalance(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const orders=await tx.testOrderEntry.aggregate({where:{userId},_sum:{amount:true}});
  const funds = await tx.paystackSandboxIntent.aggregate({
    where: { userId, status: "verified_paid" },
    _sum: { amountNaira: true },
  });
  const paid = await tx.sandboxPayout.aggregate({
    where: { userId, status: { in: ["pending", "review", "success"] } },
    _sum: { amount: true, fee: true },
  });
  return (
    (orders._sum.amount??0)+(funds._sum.amountNaira ?? 0) -
    (paid._sum.amount ?? 0) -
    (paid._sum.fee ?? 0)
  );
}
export const payoutPattern = /^cm-test-[a-f0-9-]{36}$/;
export async function checkTransfer(reference: string) {
  const row = await prisma.sandboxPayout.findUnique({ where: { reference } });
  if (!row) return "unmatched";
  if (["failed", "reversed"].includes(row.status)) return row.status;
  const data = await paystackRequest<{
    domain: string;
    reference: string;
    amount: number;
    currency: string;
    status: string;
    recipient?: { recipient_code: string };
  }>("/transfer/verify/" + encodeURIComponent(reference));
  const matches =
    data.domain === "test" &&
    data.reference === reference &&
    data.amount === row.amount * 100 &&
    data.currency === "NGN" &&
    data.recipient?.recipient_code === row.recipient;
  const status = !matches
    ? "review"
    : ["success", "failed", "reversed"].includes(data.status)
      ? data.status
      : "pending";
  if (status !== "pending") {
    await prisma.sandboxPayout.updateMany({
      where: {
        reference,
        status: {
          in:
            status === "reversed"
              ? ["pending", "review", "success"]
              : ["pending", "review"],
        },
      },
      data: { status },
    });
  }
  return (
    await prisma.sandboxPayout.findUniqueOrThrow({ where: { reference } })
  ).status;
}
