import {books,draw,statement} from "../controllers/adminBooks";
import {accounts} from "../controllers/financeAccounts";
import { Router } from "express";
import { AdminRole } from "../generated/prisma/client";
import { requireAdmin, requireAdminRole } from "../middleware/adminAuth.middleware";
import {
  getOperationsSummary, listAdminOrders, getAdminOrder, listAdminLedger,
  listAdminHolds, getAdminFinanceSummary, getAdminNotifications,
} from "../controllers/adminOperations.controller";

const router = Router();
// Platform withdrawal logging also requires Super Admin in the handler; privileges are enforced by the backend.
router.use(requireAdmin, requireAdminRole(AdminRole.super_admin));
router.get("/summary", getOperationsSummary);
router.get("/orders", listAdminOrders);
router.get("/orders/:orderId", getAdminOrder);
router.get("/finance/books",books);
router.post("/finance/draws",draw);
router.get("/finance/statement/:userId",statement);
router.get("/finance/accounts",accounts);
router.get("/finance/summary", getAdminFinanceSummary);
router.get("/finance/ledger", listAdminLedger);
router.get("/finance/holds", listAdminHolds);
router.get("/notifications", getAdminNotifications);
export default router;
