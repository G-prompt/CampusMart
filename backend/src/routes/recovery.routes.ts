import { Router } from "express";
import { createHmac, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";

const router = Router();
const purpose = "campusmart-user-password-reset";
const fields = { id: true, email: true, passwordHash: true };
type Account = { id: string; email: string; passwordHash: string };
// An atomic password change invalidates every link issued for the old credentials.
function signingKey(account: Account) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw Error("JWT configuration missing");
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        purpose,
        account.id,
        account.email,
        account.passwordHash,
      ]),
    )
    .digest();
}
const limits = new Map<string, { until: number; count: number }>();
function allow(id: string, max: number) {
  const now = Date.now();
  let entry = limits.get(id);
  if (!entry || entry.until <= now) {
    if (limits.size >= 10000) {
      for (const [key, value] of limits)
        if (value.until <= now) limits.delete(key);
      if (limits.size >= 10000) return false;
    }
    entry = { until: now + 900000, count: 0 };
    limits.set(id, entry);
  }
  return ++entry.count <= max;
}
async function sendLink(
  email: string,
  origin: string,
  from: string,
  key: string,
) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: fields,
  });
  if (!user) return;
  const token = jwt.sign({}, signingKey(user), {
    algorithm: "HS256",
    subject: user.id,
    audience: purpose,
    expiresIn: "15m",
    jwtid: randomUUID(),
  });
  const link = origin + "/auth/reset-password#" + token;
  const reply = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({
      from,
      to: [user.email],
      subject: "Reset your CampusMart password",
      text:
        "Choose a new password within 15 minutes at " +
        link +
        "\n\nIf you didn't request this, ignore this email. Never share this link.",
      html:
        '<h2>Reset your CampusMart password</h2><p>This private link expires in 15 minutes.</p><p><a href="' +
        link +
        '">Choose a new password</a></p><p>If you didn’t request this, ignore this email. Never share this link.</p>',
    }),
  });
  if (!reply.ok) throw Error("Mail rejected");
}
router.post("/forgot-password", (req, res) => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  if (email.length > 254 || !/^\S+@[^@\s]+\.\S+$/.test(email))
    return res.status(400).json({ message: "Enter a valid email." });
  const origin =
    process.env.PASSWORD_RESET_ORIGIN || process.env.ADMIN_INVITE_ORIGIN;
  const from =
    process.env.PASSWORD_RESET_FROM ||
    process.env.ORDER_MAIL_FROM ||
    process.env.ADMIN_INVITE_FROM;
  const key = process.env.RESEND_API_KEY;
  if (
    !origin ||
    !/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(origin) ||
    !key ||
    !from ||
    !process.env.JWT_SECRET
  )
    return res
      .status(503)
      .json({ message: "Password recovery is temporarily unavailable." });
  res
    .set("Cache-Control", "no-store")
    .status(202)
    .json({
      success: true,
      message:
        "If that email matches an account, a reset link will arrive shortly. Check spam too.",
    });
  if (allow("request:" + req.ip, 100) && allow("mail:" + email, 3))
    void sendLink(email, new URL(origin).origin, from, key).catch(() =>
      console.error("Password recovery email failed"),
    );
});
router.post("/reset-password", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const invalid = () =>
    res
      .status(400)
      .json({
        message: "This link has expired or is invalid. Request a new one.",
      });
  if (!allow("reset:" + req.ip, 150))
    return res.status(429).json({ message: "Try again in 15 minutes." });
  const { token, password } = req.body ?? {};
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .json({ message: "Use at least 8 characters and at most 72 bytes." });
  if (typeof token !== "string" || token.length > 1500) return invalid();
  try {
    const claims = jwt.decode(token);
    if (
      !claims ||
      typeof claims === "string" ||
      claims.aud !== purpose ||
      typeof claims.sub !== "string" ||
      claims.sub.length > 100
    )
      return invalid();
    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
      select: fields,
    });
    if (!user) return invalid();
    try {
      jwt.verify(token, signingKey(user), {
        algorithms: ["HS256"],
        subject: user.id,
        audience: purpose,
        maxAge: "15m",
      });
    } catch {
      return invalid();
    }
    if (await bcrypt.compare(password, user.passwordHash))
      return res.status(400).json({ message: "Choose a different password." });
    const result = await prisma.user.updateMany({
      where: {
        id: user.id,
        passwordHash: user.passwordHash,
        email: user.email,
      },
      data: { passwordHash: await bcrypt.hash(password, 12) },
    });
    if (result.count !== 1) return invalid();
    return res.json({
      success: true,
      message: "Password changed. Sign in with your new password.",
    });
  } catch {
    return res
      .status(503)
      .json({ message: "Unable to reset your password. Please try again." });
  }
});
export default router;
