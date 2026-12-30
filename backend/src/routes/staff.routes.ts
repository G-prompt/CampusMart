import { invitation } from "../services/adminInvites";
import { Router } from "express";

import { prisma } from "../lib/prisma";
import {
  requireAdmin,
  requireAdminRole,
  type AuthenticatedAdminRequest,
} from "../middleware/adminAuth.middleware";
import { modules } from "../services/adminGrants";
const router = Router();
const select = {
  inviteExpiresAt: true,
  id: true,
  name: true,
  email: true,
  active: true,
  grants: true,
  role: true,
  scoped: true,
};
router.use(requireAdmin, requireAdminRole("super_admin"));
router.get("/", async (_, res) =>
  res.json({
    success: true,
    modules,
    admins: await prisma.admin.findMany({ select, orderBy: { name: "asc" } }),
  }),
);
router.post("/", async (req: AuthenticatedAdminRequest, res) => {
  const { id, active, grants, action } = req.body || {};
  const name = String(req.body?.name || "").trim(),
    email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
  if (id !== undefined && (typeof id !== "string" || !id))
    return res.status(400).json({ message: "Invalid account." });
  if (req.body?.password !== undefined)
    return res
      .status(400)
      .json({ message: "Refresh the page. Passwords are set by invitees." });
  const inviting = !id || action === "resend",
    cancel = action === "cancel";
  if (
    !id &&
    (action ||
      !name ||
      name.length > 100 ||
      email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
  )
    return res
      .status(400)
      .json({ message: "Enter a name and one valid work email." });
  if (
    !cancel &&
    (!Array.isArray(grants) ||
      !grants.every((g) => modules.includes(g)) ||
      ((inviting || active) && !grants.length) ||
      (!inviting && typeof active !== "boolean"))
  )
    return res.status(400).json({ message: "Select the allowed sections." });
  const mail = inviting ? invitation() : null;
  if (inviting && !mail)
    return res
      .status(503)
      .json({
        message:
          "Configure ADMIN_INVITE_ORIGIN, RESEND_API_KEY and ADMIN_INVITE_FROM on the backend.",
      });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const before = id
        ? await tx.admin.findUnique({ where: { id }, select })
        : null;
      if (
        id &&
        (!before ||
          before.role === "super_admin" ||
          id === req.admin!.id ||
          Boolean(before.inviteExpiresAt) !== (inviting || cancel))
      )
        throw Error();
      const permissions = cancel
        ? {}
        : { grants: [...new Set<string>(grants)] };
      const data = mail
        ? mail.data
        : cancel
          ? { active: false, inviteDigest: null, inviteExpiresAt: new Date(0) }
          : { active };
      const staff = before
        ? await tx.admin.update({
            where: {
              id: before.id,
              role: { not: "super_admin" },
              inviteExpiresAt: before.inviteExpiresAt,
            },
            data: {
              ...permissions,
              ...data,
              scoped: true,
              role: "technical_admin",
            },
            select,
          })
        : await tx.admin.create({
            data: {
              name,
              email,
              ...permissions,
              ...mail!.data,
              scoped: true,
              passwordHash: "!pending",
              role: "technical_admin",
              createdByAdminId: req.admin!.id,
            },
            select,
          });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: req.admin!.id,
          targetType: "Admin",
          targetId: staff.id,
          action: cancel
            ? "cancel_invite"
            : inviting
              ? id
                ? "resend_invite"
                : "invite_staff"
              : "edit_staff",
          beforeState: JSON.stringify(before),
          afterState: JSON.stringify(staff),
        },
      });
      return staff;
    });
    if (mail) {
      try {
        await mail.send(result.email);
      } catch {
        await prisma.admin.updateMany({
          where: { id: result.id, inviteDigest: mail.data.inviteDigest },
          data: { inviteDigest: null, inviteExpiresAt: new Date(0) },
        });
        return res
          .status(502)
          .json({
            message:
              "Email delivery failed. The account is inactive. Check Resend and choose Resend invitation.",
          });
      }
    }
    return res.json({ success: true });
  } catch {
    return res
      .status(409)
      .json({
        message:
          "Cannot update this account. Check for an existing email or refresh the staff list.",
      });
  }
});
export default router;
