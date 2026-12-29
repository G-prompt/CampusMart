import { prisma } from "../lib/prisma";
import { mode } from "./mode";
const env = process.env;
export function mailEnabled(test: boolean) {
  return Boolean(
    env.RESEND_API_KEY &&
    env.ORDER_MAIL_FROM &&
    (!test || env.ORDER_MAIL_TEST_TO || env.ORDER_MAIL_SANDBOX === "true"),
  );
}
export async function drainMail() {
  if (!env.RESEND_API_KEY || !env.ORDER_MAIL_FROM) return;
  const jobs = await prisma.sellerMail.findMany({
    where: { status: "queued", nextAt: { lte: new Date() } },
    orderBy: { nextAt: "asc" },
    take: 20,
  });
  for (const job of jobs) {
    const attempts = job.attempts + 1;
    const claimed = await prisma.sellerMail.updateMany({
      where: {
        id: job.id,
        status: "queued",
        attempts: job.attempts,
        nextAt: { lte: new Date() },
      },
      data: { nextAt: new Date(Date.now() + 120000), attempts },
    });
    if (!claimed.count) continue;
    const where = { id: job.id, attempts };
    try {
      const items = await prisma.orderItem.findMany({
        where: {
          orderId: job.orderId,
          vendorId: job.sellerId,
          status: "pending",
          order: { sandbox: job.sandbox, paymentStatus: "paid" },
        },
        select: {
          vendor: { select: { email: true } },
          productTitle: true,
          quantity: true,
          lineTotal: true,
        },
      });
      if (
        !items.length ||
        !mailEnabled(job.sandbox) ||
        (!job.sandbox && mode() !== "live") ||
        Date.now() - job.createdAt.getTime() > 23 * 3600000
      ) {
        await prisma.sellerMail.update({ where, data: { status: "skipped" } });
        continue;
      }
      const subject =
        (job.sandbox ? "[TEST – no delivery] " : "") +
        "CampusMart · New order #" +
        job.orderId.slice(-8).toUpperCase();
      const link =
        (env.ORDER_MAIL_SITE || "https://campus-mart.com.ng").replace(
          /\/$/,
          "",
        ) + "/vendor/orders";
      const text = [
        subject,
        "",
        ...items.map(
          (i) =>
            i.quantity +
            " × " +
            i.productTitle.replace(/[\r\n]/g, " ") +
            " · ₦" +
            i.lineTotal.toLocaleString("en-NG"),
        ),
        "",
        "Review and confirm within 24 hours of placement.",
        link,
      ].join("\n");
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + env.RESEND_API_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": "order/" + job.id,
        },
        body: JSON.stringify({
          from: env.ORDER_MAIL_FROM,
          to: [
            (job.sandbox && env.ORDER_MAIL_TEST_TO) || items[0].vendor.email,
          ],
          subject,
          text,
        }),
      });
      if (!response.ok) throw Error();
      const result = (await response.json()) as { id: string };
      if (!result.id) throw Error();
      await prisma.sellerMail.update({
        where,
        data: { status: "accepted", providerId: result.id },
      });
    } catch {
      console.warn("Seller email attempt failed", job.id, attempts);
      await prisma.sellerMail.update({
        where,
        data: {
          status: attempts >= 6 ? "failed" : "queued",
          nextAt: new Date(Date.now() + 60000 * 2 ** attempts),
        },
      });
    }
  }
}
export const sendQueued = () =>
  void drainMail().catch(() => console.error("Seller mail queue unavailable"));
