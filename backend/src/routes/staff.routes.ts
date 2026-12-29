import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import {
  requireAdmin,
  requireAdminRole,
  type AuthenticatedAdminRequest,
} from "../middleware/adminAuth.middleware";
import { modules } from "../services/adminGrants";
const router = Router();
const select = {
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
  const { id, active, grants, password } = req.body || {};
  const email = String(req.body?.email || "")
      .trim()
      .toLowerCase(),
    name = String(req.body?.name || "").trim();
  if (
    (id !== undefined && typeof id !== "string") ||
    typeof active !== "boolean" ||
    !Array.isArray(grants) ||
    !grants.every((g) => modules.includes(g)) ||
    (active && !grants.length)
  )
    return res.status(400).json({ message: "Select the allowed modules." });
  if (
    !id &&
    (!/^\S+@\S+\.\S+$/.test(email) ||
      !name ||
      name.length > 100 ||
      typeof password !== "string" ||
      password.trim().length < 14 ||
      Buffer.byteLength(password) > 72)
  )
    return res
      .status(400)
      .json({
        message:
          "Enter a valid name, email and a unique password of 14 to 72 bytes.",
      });
  const hash = id ? "" : await bcrypt.hash(password, 12);
  try {
    await prisma.$transaction(async (tx) => {
      const data = {
        active,
        scoped: true,
        grants: [...new Set<string>(grants)],
      };
      const before = id
        ? await tx.admin.findUnique({ where: { id }, select })
        : null;
      if (
        id &&
        (!before || before.role === "super_admin" || id === req.admin!.id)
      )
        throw Error();
      const staff = id
        ? await tx.admin.update({
            where: { id, role: { not: "super_admin" } },
            data: { ...data, role: "technical_admin" },
            select,
          })
        : await tx.admin.create({
            data: {
              name,
              email,
              ...data,
              passwordHash: hash,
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
          action: id ? "edit_staff" : "create_staff",
          beforeState: JSON.stringify(before),
          afterState: JSON.stringify(staff),
        },
      });
    });
    return res.json({ success: true });
  } catch {
    return res
      .status(409)
      .json({ message: "Check for a duplicate email or protected account." });
  }
});
export default router;
