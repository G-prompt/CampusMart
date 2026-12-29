import {tester} from "../services/testOrders";
import type {AuthenticatedRequest} from "../middleware/auth.middleware";
import {
  activity,
  banks,
  preview,
  withdraw,
} from "../controllers/sandboxPayout.controller";
import { quote } from "../controllers/paystackSandbox.controller";
import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import {
  paystackSandboxStatus,
  startPaystackSandbox,
  verifyPaystackSandboxIntent,
} from "../controllers/paystackSandbox.controller";
const router = Router();
router.use(requireAuth);
router.use((req:AuthenticatedRequest,res,next)=>{if(!tester(req.user!.id))return res.sendStatus(403);next()});
router.get("/activity", activity);
router.get("/quote", quote);
router.get("/banks", banks);
router.post("/preview", preview);
router.post("/withdraw", withdraw);
router.get("/status", paystackSandboxStatus);
router.post("/funding", startPaystackSandbox);
router.post("/funding/:reference/verify", verifyPaystackSandboxIntent);
export default router;
