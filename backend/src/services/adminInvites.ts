import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { prisma } from "../lib/prisma";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function invitation() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.ADMIN_INVITE_FROM || process.env.ORDER_MAIL_FROM;
  const base = process.env.ADMIN_INVITE_ORIGIN;
  if (!key || !from || !base) return null;
  let origin: URL;
  try {
    origin = new URL(base);
  } catch {
    return null;
  }
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    return null;
  const token = randomBytes(32).toString("hex");
  const link = origin.origin + "/admin/accept#" + token;
  const data = {
    inviteDigest: digest(token),
    inviteExpiresAt: new Date(Date.now() + 86400000),
    active: false,
  };
  return {
    data,
    async send(email: string) {
      const reply = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: "Your CampusMart admin invitation",
          text:
            "Set your CampusMart admin password within 24 hours using this single-use link:\n\n" +
            link +
            "\n\nIf this was unexpected, ignore this email. Do not forward this link.",
          html:
            '<h2>Join CampusMart Admin</h2><p>Use this private link within 24 hours to create your password.</p><p><a href="' +
            link +
            '">Set your password</a></p><p>This link works once. If you did not expect this invitation, ignore it.</p>',
        }),
      });
      if (!reply.ok) throw Error("Invite delivery failed");
    },
  };
}
export async function acceptInvite(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  const { token, password } = req.body || {};
  const invalid = () =>
    res
      .status(400)
      .json({
        message:
          "This invitation is invalid or expired. Ask your super admin for a new one.",
      });
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
    return invalid();
  if (
    typeof password !== "string" ||
    password.trim().length < 14 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .json({
        message: "Choose a password of at least 14 characters, up to 72 bytes.",
      });
  try {
    const filter = {
      inviteDigest: digest(token),
      active: false,
      scoped: true,
      role: "technical_admin" as const,
    };
    const admin = await prisma.admin.findFirst({
      where: { ...filter, inviteExpiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!admin) return invalid();
    const passwordHash = await bcrypt.hash(password, 12);
    const ok = await prisma.$transaction(async (tx) => {
      const changed = await tx.admin.updateMany({
        where: { ...filter, id: admin.id, inviteExpiresAt: { gt: new Date() } },
        data: {
          passwordHash,
          active: true,
          inviteDigest: null,
          inviteExpiresAt: null,
        },
      });
      if (!changed.count) return false;
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: admin.id,
          targetType: "Admin",
          targetId: admin.id,
          action: "accept_invite",
        },
      });
      return true;
    });
    return ok ? res.json({ success: true }) : invalid();
  } catch {
    return res
      .status(500)
      .json({ message: "Could not set password. Try again." });
  }
}
