import { Router } from "express";
import { AdminRole } from "../generated/prisma/client";
import { listAdminAccounts,changeAccount } from "../controllers/adminAccounts.controller";
import { requireAdmin, requireAdminRole } from "../middleware/adminAuth.middleware";

const router = Router();

router.get("/:directory", requireAdmin, requireAdminRole(AdminRole.super_admin), listAdminAccounts);

router.post("/users/:id/action",requireAdmin,requireAdminRole(AdminRole.super_admin),changeAccount);
export default router;
