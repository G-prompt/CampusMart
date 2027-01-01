import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import {
  requireAuth,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware";
import { prisma as p } from "../lib/prisma";
import { totalKobo } from "../services/sandboxMoney";
import { configured, funding } from "../services/mode";
import { request, reconcile } from "../services/liveMoney";
import { banks, preview, withdraw } from "../controllers/livePayout.controller";
import { verifyPaystackWebhookSignature } from "../integrations/paystackWebhookSignature";
export async function webhook(req: Request, res: Response) {
  if (!configured()) return res.sendStatus(503);
  if (
    !verifyPaystackWebhookSignature(
      req.body,
      req.get("paystack-signature"),
      undefined,
      process.env.PAYSTACK_WEBHOOK_SECRET,
      undefined,
    )
  )
    return res.sendStatus(401);
  try {
    const { event, data } = JSON.parse(req.body.toString("utf8"));
    if (
      [
        "charge.success",
        "transfer.success",
        "transfer.failed",
        "transfer.reversed",
      ].includes(event) &&
      typeof data?.reference === "string" &&
      /^cm-(in|out)-[a-f0-9-]{36}$/.test(data.reference)
    ) {
      const result = await reconcile(data.reference);
      if (
        result === "pending" ||
        (event === "transfer.reversed" && result === "success")
      )
        return res.sendStatus(503);
    }
    return res.sendStatus(200);
  } catch {
    return res.sendStatus(503);
  }
}
const router = Router();
router.use(requireAuth);
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!configured()) return res.sendStatus(503);
  next();
});
router.get("/banks", banks);
router.post("/preview", preview);
router.post("/withdraw", withdraw);
router.get("/activity", async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const row = await p.liveWallet.findUnique({ where: { userId } });
  const items = await p.moneyRequest.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      reference: true,
      status: true,
      amount: true,
      feeKobo: true,
      kind: true,
      createdAt: true,
      lastFour: true,
    },
  });
  res.json({ success: true, balance: row?.balance ?? 0, items });
});
router.post("/verify", async (req: AuthenticatedRequest, res) => {
  const ref = req.body?.reference;
  if (typeof ref !== "string" || !/^cm-(in|out)-[a-f0-9-]{36}$/.test(ref))
    return res.sendStatus(400);
  try {
    return res.json({
      success: true,
      status: await reconcile(ref, req.user!.id),
    });
  } catch {
    return res.sendStatus(503);
  }
});
router.post("/fund", async (req: AuthenticatedRequest, res) => {
  const { amount, confirmedKobo } = req.body || {};
  if (
    !funding() ||
    !Number.isSafeInteger(amount) ||
    amount < 1000 ||
    amount > 50000
  )
    return res.sendStatus(400);
  const kobo = totalKobo(amount);
  if (confirmedKobo === undefined) return res.json({ success: true, kobo });
  if (confirmedKobo !== kobo) return res.sendStatus(409);
  const userId = req.user!.id;
  if (
    (await p.moneyRequest.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - 60000) } },
    })) >= 6
  )
    return res.sendStatus(429);
  const { email } = await p.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  const reference = "cm-in-" + randomUUID();
  await p.moneyRequest.create({
    data: {
      reference,
      kind: "deposit",
      email,
      userId,
      amount,
      feeKobo: kobo - amount * 100,
    },
  });
  try {
    const d = await request("/transaction/initialize", {
      method: "POST",
      body: {
        email,
        reference,
        amount: kobo,
        currency: "NGN",
        channels: ["bank_transfer"],
        callback_url: "https://campus-mart.com.ng/wallet",
      },
    });
    if (
      d.reference !== reference ||
      !/^[-_a-zA-Z0-9]{8,128}$/.test(d.access_code || "")
    )
      throw Error();
    return res.json({ success: true, reference, checkoutUrl:d.authorization_url, accessCode: d.access_code });
  } catch {
    return res
      .status(502)
      .json({
        message: "Could not start this payment. Check recent requests.",
      });
  }
});
export default router;
