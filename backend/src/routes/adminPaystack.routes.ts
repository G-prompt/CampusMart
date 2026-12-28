import {
  accounts,
  inspect,
  recheck,
  openTransfers,
} from "../controllers/sandboxPayout.controller";
import { Router } from "express";
import { AdminRole } from "../generated/prisma/client";
import {
  requireAdmin,
  requireAdminRole,
} from "../middleware/adminAuth.middleware";
import {
  listPaystackSandboxTests,
  listPaystackWebhookEvents,
  reconcilePaystackAdmin,
} from "../controllers/adminPaystack.controller";

const router = Router();
router.use(requireAdmin, requireAdminRole(AdminRole.super_admin));
router.get("/wallets", accounts);
router.get("/payouts", openTransfers);
router.get("/wallets/:id", inspect);
router.post("/payouts/:reference/check", recheck);
router.get("/", listPaystackSandboxTests);
router.get("/events", listPaystackWebhookEvents);
router.post("/:reference/reconcile", reconcilePaystackAdmin);
export default router;
