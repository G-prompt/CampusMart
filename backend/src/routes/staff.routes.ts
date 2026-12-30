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
// Irreversible login removal. Keep the actor id and name for existing audit references.
const removed = "!removed";
const retained = { passwordHash: { not: removed } };
const select = {
  updatedAt: true,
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
    admins: await prisma.admin.findMany({
      where: retained,
      select,
      orderBy: { name: "asc" },
    }),
  }),
);
router.post("/remove", async (req: AuthenticatedAdminRequest, res) => {
  const actor = req.admin;
  if (!actor || actor.role !== "super_admin")
    return res.status(403).json({ message: "Super Admin required." });
  const { id, email, reason, updatedAt, confirm } = req.body || {};
  if (id === actor.id)
    return res.status(403).json({ message: "You cannot remove yourself." });
  if (
    typeof id !== "string" ||
    !id ||
    typeof email !== "string" ||
    typeof updatedAt !== "string" ||
    confirm !== "REMOVE" ||
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.length > 500
  )
    return res
      .status(400)
      .json({
        message: "Confirm the email and give a reason of 5 to 500 characters.",
      });
  try {
    const done = await prisma.$transaction(async (tx) => {
      const before = await tx.admin.findUnique({
        where: { id, ...retained },
        select,
      });
      if (
        !before ||
        before.role === "super_admin" ||
        before.email.toLowerCase() !== email.trim().toLowerCase() ||
        before.updatedAt.toISOString() !== updatedAt
      )
        return false;
      const change = await tx.admin.updateMany({
        where: {
          id,
          ...retained,
          role: { not: "super_admin" },
          updatedAt: before.updatedAt,
          email: before.email,
          inviteExpiresAt: before.inviteExpiresAt,
          active: before.active,
        },
        data: {
          active: false,
          grants: [],
          scoped: true,
          role: "technical_admin",
          inviteDigest: null,
          inviteExpiresAt: null,
          passwordHash: removed,
          email: "removed-" + before.id + "@deleted.invalid",
        },
      });
      if (change.count !== 1) return false;
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: actor.id,
          targetType: "Admin",
          targetId: id,
          action: before.inviteExpiresAt
            ? "delete_staff_invitation"
            : "delete_staff",
          reason: reason.trim(),
          beforeState: JSON.stringify(before),
          afterState: JSON.stringify({
            removed: true,
            active: false,
            grants: [],
          }),
        },
      });
      return true;
    });
    if (!done)
      return res
        .status(409)
        .json({
          message:
            "Account changed or protected. Refresh and review your selection.",
        });
    return res.json({ success: true });
  } catch {
    return res
      .status(500)
      .json({
        message:
          "Could not complete removal. Refresh the staff list before retrying.",
      });
  }
});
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
    return res.status(503).json({
      message:
        "Configure ADMIN_INVITE_ORIGIN, RESEND_API_KEY and ADMIN_INVITE_FROM on the backend.",
    });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const before = id
        ? await tx.admin.findUnique({ where: { id, ...retained }, select })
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
              ...retained,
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
        return res.status(502).json({
          message:
            "Email delivery failed. The account is inactive. Check Resend and choose Resend invitation.",
        });
      }
    }
    return res.json({ success: true });
  } catch {
    return res.status(409).json({
      message:
        "Cannot update this account. Check for an existing email or refresh the staff list.",
    });
  }
});
export default router;
