import { prisma as p } from "../lib/prisma";
import { configured } from "./mode";
export async function request<T = any>(
  path: string,
  options?: { method?: string; body?: unknown },
): Promise<T> {
  if (!configured()) throw Error("Unavailable");
  const res = await fetch("https://api.paystack.co" + path, {
    method: options?.method || "GET",
    headers: {
      Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  const data = await res.json();
  if (!res.ok || data?.status !== true || !data.data)
    throw Error("Provider unavailable");
  return data.data;
}
export async function reconcile(reference: string, owner?: string) {
  const row = await p.moneyRequest.findUnique({ where: { reference } });
  if (!row || (owner && row.userId !== owner)) return "unknown";
  const deposit = row.kind === "deposit";
  if (
    row.status === "reversed" ||
    row.status === "failed" ||
    (deposit && row.status === "success")
  )
    return row.status;
  const d = await request(
    (deposit ? "/transaction/verify/" : "/transfer/verify/") +
      encodeURIComponent(reference),
  );
  const valid =
    d.domain === "live" &&
    d.reference === reference &&
    d.currency === "NGN" &&
    d.amount === row.amount * 100 + (deposit ? row.feeKobo : 0) &&
    (deposit
      ? d.customer?.email?.toLowerCase() === row.email?.toLowerCase()
      : d.recipient?.recipient_code === row.recipient);
  const status = !valid
    ? "review"
    : d.status === "success"
      ? "success"
      : !deposit && ["reversed", "failed"].includes(d.status)
        ? d.status
        : "pending";
  if (status === "pending") return row.status;
  const providerId = deposit && status === "success" ? String(d.id) : undefined;
  if (providerId !== undefined && !/^\d+$/.test(providerId))
    throw Error("Missing transaction ID");
  return p.$transaction(async (tx) => {
    const claim = await tx.moneyRequest.updateMany({
      where: {
        reference,
        status: {
          in:
            status === "reversed"
              ? ["pending", "review", "success"]
              : ["pending", "review"],
        },
      },
      data: { status, providerId },
    });
    if (
      claim.count === 1 &&
      ((deposit && status === "success") ||
        (!deposit && (status === "reversed" || status === "failed")))
    ) {
      const userId = row.userId,
        amount = deposit ? row.amount : row.amount + row.feeKobo / 100;
      await tx.liveWallet.upsert({
        where: { userId },
        create: { userId, balance: amount },
        update: { balance: { increment: amount } },
      });
      await tx.liveEntry.create({
        data: {
          userId,
          amount,
          reference: deposit ? reference : "return:" + reference,
          kind: deposit ? "deposit" : "withdrawal_return",
        },
      });
    }
    return (await tx.moneyRequest.findUniqueOrThrow({ where: { reference } }))
      .status;
  });
}
